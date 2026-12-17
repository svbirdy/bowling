using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Bowling.Server.Data.Migrations;

/// <inheritdoc />
public partial class _20261217155909_FramesBehind : Migration
{
    /// <inheritdoc />
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<int>(
            name: "FramesBehind",
            table: "GameEntries",
            type: "INTEGER",
            nullable: false,
            defaultValue: 0);
    }

    /// <inheritdoc />
    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(
            name: "FramesBehind",
            table: "GameEntries");
    }
}
