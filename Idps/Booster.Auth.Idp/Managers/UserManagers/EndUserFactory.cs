using Booster.Auth.Common.Internal.Constants;
using Booster.Auth.Common.Internal.EntityExtensions;
using Booster.Auth.Common.Internal.Helpers;
using Booster.Auth.Database.Models;
using Booster.Auth.Database.Models.Enums;
using Booster.Auth.Idp.Features._base;
using Booster.Auth.Idp.Features._base.Entities;
using Booster.Auth.Z.Grpc;
using Booster.Database.Repositories;
using Booster.Auth.Common.Internal.Licensing;
using Booster.ExceptionManager.Abstraction.Exceptions;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Booster.Auth.Idp.Managers.UserManagers;

/// <summary>
/// Son kullanici olusturmanin TEK noktasi (panelden ekleme, CSV ice aktarma).
/// Principal + havuzun varsayilan rol/kapsamlari + FGA end_user iliskisi.
/// <para>
/// Self-servis kayit, federasyon ve LDAP ilk girisi kendi kayitlarini olusturur ama limit kontrolunu ve FGA iliskisini
/// <see cref="RunWithinUserLimitAsync"/> ile yapar; boylece kullanici olusturan HER yol tek kontrolden gecer.
/// </para>
/// Cagiran, havuzun sistem baglaminda (<c>BeginSystemContext(poolId)</c>) olmalidir.
/// </summary>
public sealed class EndUserFactory(
    IAsyncRepository<Principal, IdpDbContext> principalRepository,
    IAsyncRepository<PrincipalScope, IdpDbContext> principalScopeRepository,
    IAsyncRepository<PrincipalRole, IdpDbContext> principalRoleRepository,
    AuthorizationService.AuthorizationServiceClient authorizationClient,
    IdpDbContext db,
    ILicenseLimitService licenseLimits,
    ILogger<EndUserFactory> logger)
{
    // Yetki servisi normalde milisaniyelerde yanit verir; takilirsa kayit istegi (ve baglantisi) suresiz beklemesin.
    private static readonly TimeSpan RelationWriteTimeout = TimeSpan.FromSeconds(3);

    // Arka plan denemeleri: araliklar toplam ~4 dk; cagri basina daha genis sinir (kuyruk erimis olur).
    private static readonly TimeSpan[] BackgroundRetryDelays =
        [TimeSpan.FromSeconds(5), TimeSpan.FromSeconds(15), TimeSpan.FromSeconds(30), TimeSpan.FromSeconds(60), TimeSpan.FromSeconds(120)];
    private static readonly TimeSpan BackgroundWriteTimeout = TimeSpan.FromSeconds(10);
    private static readonly SemaphoreSlim BackgroundWrites = new(4, 4);

    // Geri alma ayri, kisa bir sinirla: istek iptal edilmis olsa da tamamlanmali.
    private static readonly TimeSpan RollbackTimeout = TimeSpan.FromSeconds(10);

    /// <summary>
    /// Lisansin kullanici limitine sayilan kullanicilar: tum havuzlarda Type=User; yonetim havuzu (panel yoneticileri)
    /// ve silinmisler HARIC. Pasif/askidaki kullanicilar sayilir (yeniden acilabilirler). Servis hesaplari sayilmaz.
    /// </summary>
    public Task<int> CountLicensedUsersAsync(CancellationToken ct) =>
        db.Principals.IgnoreQueryFilters().CountAsync(p =>
            p.Type == PrincipalType.User && p.IsolationId != AuthConstants.ManagementPoolId && p.DeletedTime == null, ct);

    /// <summary>
    /// Yeni kullanici olusturan HER yol bunu kullanir. Uc adim:
    /// <list type="number">
    /// <item>Transaction + lisans kilidi altinda: say, <paramref name="create"/> (ekle + SaveChanges), commit.
    /// Kilit TUM kullanici olusturmalari siraya dizer; bu yuzden <paramref name="create"/> icinde YAVAS IS OLMAZ
    /// (parola ozeti, gRPC, e-posta). Ozet kilitten ONCE hesaplanir. Eskiden ozet (~20-70 ms islemci) ve yetki
    /// servisi cagrisi kilit altindaydi: toplu kayit saniyede 1-5'e dusuyordu.</item>
    /// <item>Commit'ten SONRA FGA <c>end_user</c> iliskisi, 3 sn sinirla (kilit ve DB baglantisi birakilmis halde).</item>
    /// <item>Iliski yazilamazsa: yonetim havuzunda kullanici GERI ALINIR ve "sistem yogun" (503) doner; diger
    /// havuzlarda kullanici kalir, iliski arka planda yeniden denenir. Bkz. <see cref="WriteEndUserRelationAsync"/>.</item>
    /// </list>
    /// Limit doluysa <c>LICENSE_LIMIT_USERS</c> (ya da <paramref name="rejectWith"/>); ayni kimlik bilgisiyle es zamanli
    /// ikinci kayit tekil index'e carparsa <c>idp.identifier_already_exists</c> (once 500 donuyordu).
    /// </summary>
    /// <param name="principalId">Olusturulacak kullanici (<paramref name="create"/> bu Id ile ekler).</param>
    /// <param name="poolId">Kullanicinin havuzu (end_user iliskisinin nesnesi).</param>
    public async Task RunWithinUserLimitAsync(Guid principalId, Guid poolId, Func<CancellationToken, Task> create,
        CancellationToken ct, string? rejectWith = null)
    {
        try
        {
            await using var tx = await db.Database.BeginTransactionAsync(ct);
            await licenseLimits.EnsureCanCreateAsync(db, LicensedResource.Users, CountLicensedUsersAsync, ct, rejectWith);
            await create(ct);
            await tx.CommitAsync(ct);
        }
        catch (DbUpdateException e) when (e.InnerException is PostgresException { SqlState: PostgresErrorCodes.UniqueViolation, TableName: "Principals" })
        {
            // On kontrol (AnyAsync) ile ekleme arasinda ayni e-posta / kullanici adi / telefonla baska bir istek kaydoldu
            // (cift tiklama, es zamanli iki istek). Eklenemeyen kayitlar izlemeden cikarilir: ayni DbContext'le devam
            // eden cagiran (CSV ice aktarma) sonraki SaveChanges'te bunlari yeniden gondermesin.
            db.ChangeTracker.Clear();
            throw new BusinessException(IdpMessageKeys.IdentifierAlreadyExists);
        }

        await WriteEndUserRelationAsync(principalId, poolId);
    }

    /// <summary>
    /// Yonetim deposuna "kullanici bu havuzun son kullanicisi" iliskisini yazar (idempotent: on_duplicate = ignore).
    /// Commit'ten SONRA ve 3 sn sinirla: yetki servisi yavaslarsa kayit istekleri (ve kilit) onu beklemez.
    /// <para>
    /// YAZILAMAZSA ne olacagi, iliskiyi KIMIN OKUDUGUNA gore secildi. Okuyan tek yer yonetim API'sindeki
    /// <c>pool#end_user</c> kontroludur (or. firma olusturma; nesne = token'in <c>actor</c> havuzu, panel icin her zaman
    /// yonetim havuzu). Musteri havuzlarinda iliskiyi okuyan hicbir akis yoktur (giris, token, panel listeleri
    /// veritabanindan calisir; hesap silme iliskiyi idempotent siler).
    /// </para>
    /// <list type="bullet">
    /// <item><b>Yonetim havuzu</b> (panel kullanicisi; iliski yetki girdisidir): yeni kullanici KALICI SILINIR ve
    /// <see cref="ServiceBusyException"/> (503) doner; yonetici yeniden dener. Degismez: "panel kullanicisi varsa
    /// iliskisi de var". Iliskisiz kalsaydi kullanici kalici olarak 403 alirdi (duzeltecek is / outbox yok).</item>
    /// <item><b>Diger havuzlar</b>: kullanici KALIR, iliski arka planda yeniden denenir (5 deneme, ~4 dk). Neden
    /// geri alinmiyor: OpenFGA yazmalari depo basina SIRAYLA isler (yerel olcum: ~15 yazma/sn); toplu kayitta yazma
    /// kuyrugu 3 sn'yi asinca hic okunmayan bir iliski yuzunden kayitlar reddedilir, silme + yeniden deneme de ayni
    /// kuyrugu daha cok doldururdu. Denemeler tukenirse ya da surec o sirada kapanirsa iliski EKSIK kalir (Error
    /// logu); bugun hicbir akisi etkilemez.</item>
    /// </list>
    /// <para>
    /// Kalan dar pencere (yonetim havuzu): commit ile bu cagri arasinda surec olurse kullanici iliskisiz kalir (once
    /// de tersi vardi: iliski yazilip kayit geri alinabiliyordu); iliski elle yazilmalidir (AuthZ <c>POST /authz/relations</c>).
    /// </para>
    /// </summary>
    private async Task WriteEndUserRelationAsync(Guid principalId, Guid poolId)
    {
        var request = EndUserRelation(principalId, poolId);
        try
        {
            // Istegin iptal belirteci KULLANILMAZ: kayit commit edildi; istemci baglantiyi kesse de iliski yazilmali.
            await authorizationClient.WriteRelationsAsync(request, deadline: DateTime.UtcNow.Add(RelationWriteTimeout));
            return;
        }
        catch (Exception e)
        {
            // Yigin izi yazilmaz: dalga sirasinda yuzlerce kez tekrarlanabilir; neden (sure asimi / ulasilamadi) yeter.
            logger.LogWarning("end_user iliskisi {Timeout} sn icinde yazilamadi ({Reason}) {PrincipalId} (havuz {Pool}).",
                RelationWriteTimeout.TotalSeconds, (e as global::Grpc.Core.RpcException)?.StatusCode.ToString() ?? e.GetType().Name, principalId, poolId);
        }

        if (poolId != AuthConstants.ManagementPoolId)
        {
            RetryEndUserRelationInBackground(request, principalId, poolId);
            return;
        }

        try
        {
            await DeleteCreatedUserAsync(principalId);
        }
        catch (Exception e)
        {
            // Hem yetki servisi hem veritabani sorunlu: kullanici iliskisiz KALDI. Elle duzeltme icin Error.
            logger.LogError(e, "Yeni kullanici geri alinamadi; end_user iliskisi EKSIK {PrincipalId} (havuz {Pool}).", principalId, poolId);
            throw new ServiceBusyException();
        }

        // Sure asiminda yazma sunucuda yine de tamamlanmis olabilir: sahipsiz iliski kalmasin (en iyi caba, idempotent).
        FireAndForget.Run(logger, "end_user iliskisi temizligi",
            token => authorizationClient.DeleteRelationsAsync(request, cancellationToken: token).ResponseAsync);

        throw new ServiceBusyException();
    }

    /// <summary>
    /// Arka planda yeniden deneme (yalnizca yonetim havuzu DISI; bkz. <see cref="WriteEndUserRelationAsync"/>).
    /// Istek beklemez. Bellekte tutulur: surec kapanirsa bekleyen denemeler kaybolur (kabul; outbox yok).
    /// Ayni anda en fazla <see cref="BackgroundWrites"/> deneme calisir ki toparlanan yetki servisine yuklenilmesin.
    /// </summary>
    private void RetryEndUserRelationInBackground(WriteRelationsRequest request, Guid principalId, Guid poolId)
    {
        // Istek kapsami (scope) bittikten sonra da kullanilacaklar yerel degiskene alinir.
        var client = authorizationClient;
        var log = logger;

        _ = Task.Run(async () =>
        {
            foreach (var delay in BackgroundRetryDelays)
            {
                await Task.Delay(delay);
                await BackgroundWrites.WaitAsync();
                try
                {
                    await client.WriteRelationsAsync(request, deadline: DateTime.UtcNow.Add(BackgroundWriteTimeout));
                    return;
                }
                catch (Exception)
                {
                    // Sonraki denemeye birakilir; son durum asagida loglanir.
                }
                finally
                {
                    BackgroundWrites.Release();
                }
            }

            log.LogError("end_user iliskisi yazilamadi, denemeler tukendi; iliski EKSIK {PrincipalId} (havuz {Pool}).", principalId, poolId);
        });
    }

    /// <summary>
    /// Az once olusturulan kullaniciyi HIC OLMAMIS gibi kalici siler (soft-delete degil: kimlik bilgileri tekil
    /// index'te ve lisans sayiminda yer tutmasin, kullanici ayni bilgilerle hemen yeniden kaydolabilsin).
    /// Yalnizca olusturma adiminda eklenen tablolar; oturum / izin gibi kayitlar henuz yoktur.
    /// </summary>
    private async Task DeleteCreatedUserAsync(Guid principalId)
    {
        using var cts = new CancellationTokenSource(RollbackTimeout);
        var ct = cts.Token;

        // Izlenen (az once kaydedilmis) nesneler sonraki bir SaveChanges'te guncelleme olarak geri gelmesin.
        db.ChangeTracker.Clear();

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.PasswordHistories.IgnoreQueryFilters().Where(x => x.PrincipalId == principalId).ExecuteDeleteAsync(ct);
        await db.LocalCredentials.IgnoreQueryFilters().Where(x => x.PrincipalId == principalId).ExecuteDeleteAsync(ct);
        await db.PrincipalIdentities.IgnoreQueryFilters().Where(x => x.PrincipalId == principalId).ExecuteDeleteAsync(ct);
        await db.PrincipalRoles.IgnoreQueryFilters().Where(x => x.PrincipalId == principalId).ExecuteDeleteAsync(ct);
        await db.PrincipalScopes.IgnoreQueryFilters().Where(x => x.PrincipalId == principalId).ExecuteDeleteAsync(ct);
        await db.Principals.IgnoreQueryFilters().Where(x => x.Id == principalId).ExecuteDeleteAsync(ct);
        await tx.CommitAsync(ct);
    }

    private static WriteRelationsRequest EndUserRelation(Guid principalId, Guid poolId)
    {
        var request = new WriteRelationsRequest { IsolationId = AuthConstants.ManagementPoolId.ToString() };
        request.Tuples.Add(new RelationTuple
        {
            User = AuthConstants.User(principalId),
            Relation = AuthConstants.EndUserRelation,
            Object = AuthConstants.Pool(poolId)
        });
        return request;
    }

    public static string NormalizeEmail(string email) => email.Trim().ToLowerInvariant();

    public Task<bool> EmailExistsAsync(string normalizedEmail, CancellationToken ct) =>
        principalRepository.AnyAsync(p => p.Email == normalizedEmail, cancellationToken: ct);

    /// <summary>
    /// Parolasiz kullanici (parolayi davet baglantisindan kendisi belirler): limit kontrolu + kayit + FGA iliskisi.
    /// Davet e-postasi bu cagri DONDUKTEN sonra gonderilir (InvitationManager): gonderim geri alinamaz.
    /// </summary>
    public async Task<Principal> CreateInvitedAsync(ClientData pool, string displayName, string normalizedEmail, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        var principal = new Principal
        {
            Id = EntityId.New(),
            DisplayName = displayName.Trim(),
            Email = normalizedEmail,
            // Davet kabul edilince (baglantiya tiklandiginda) dogrulanmis sayilir.
            EmailVerified = false,
            Type = PrincipalType.User,
            Status = PrincipalStatus.Active,
            CreatedTime = now
        };

        await RunWithinUserLimitAsync(principal.Id, pool.IsolationId, async c =>
        {
            await principalRepository.AddAsync(principal, c);

            foreach (var role in pool.DefaultRoles)
                await principalRoleRepository.AddAsync(new PrincipalRole
                {
                    Id = EntityId.New(),
                    PrincipalId = principal.Id,
                    RoleId = role.RoleId,
                    RoleName = role.RoleName,
                    CreatedTime = now
                }, c);

            foreach (var scope in pool.DefaultScopes)
                await principalScopeRepository.AddAsync(new PrincipalScope
                {
                    Id = EntityId.New(),
                    PrincipalId = principal.Id,
                    Scope = scope,
                    CreatedTime = now
                }, c);

            await principalRepository.SaveChangesAsync(c);
        }, ct);

        return principal;
    }
}
