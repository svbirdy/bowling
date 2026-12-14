using System.Reflection.Metadata;

[assembly: MetadataUpdateHandler(typeof(Bowling.Server.Live.HotReloadNotifier))]

namespace Bowling.Server.Live;

/// <summary>
/// Wird von <c>dotnet watch</c> nach jedem eingespielten Hot Reload aufgerufen (der Prozess läuft weiter, nur der Code
/// ist neu). In der Entwicklung trennt <c>Program.cs</c> daraufhin alle Live-Verbindungen. Die Browser verbinden sich
/// neu und laden ihre Daten mit dem geänderten Backend-Code.
/// </summary>
public static class HotReloadNotifier
{
    public static event Action? Updated;

    // Signatur von MetadataUpdateHandler vorgegeben.
    public static void ClearCache(Type[]? updatedTypes) { }

    public static void UpdateApplication(Type[]? updatedTypes) => Updated?.Invoke();
}
