using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Booster.Auth.Idp.Migrations
{
    /// <inheritdoc />
    public partial class AppleRevocationToken : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "ProviderKey",
                table: "PrincipalIdentities",
                type: "character varying(100)",
                maxLength: 100,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "RevocationTokenProtected",
                table: "PrincipalIdentities",
                type: "character varying(4000)",
                maxLength: 4000,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ProviderKey",
                table: "PrincipalIdentities");

            migrationBuilder.DropColumn(
                name: "RevocationTokenProtected",
                table: "PrincipalIdentities");
        }
    }
}
