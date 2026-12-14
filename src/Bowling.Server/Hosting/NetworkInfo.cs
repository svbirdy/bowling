using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;

namespace Bowling.Server.Hosting;

public sealed class NetworkOptions
{
    public const string SectionName = "Network";

    /// <summary>Port, auf dem die Anwendung auf allen Netzwerkschnittstellen lauscht.</summary>
    public int Port { get; set; } = 5080;

    /// <summary>Port des Vite-Dev-Servers (nur im Debug-Modus relevant).</summary>
    public int DevServerPort { get; set; } = 5173;
}

/// <summary>
/// Ermittelt zur Laufzeit den Rechnernamen, unter dem die Anwendung im internen Netz erreichbar ist.
/// Der Name wird nicht konfiguriert, sondern immer vom aktuellen Rechner gelesen.
/// </summary>
public sealed class NetworkInfo
{
    public NetworkInfo(int port, int devServerPort)
    {
        Port = port;
        DevServerPort = devServerPort;
        HostName = ReadHostName();
        FullyQualifiedHostName = ReadFullyQualifiedHostName(HostName);
        IpAddresses = ReadIpAddresses();
    }

    public string HostName { get; }
    public string? FullyQualifiedHostName { get; }
    public IReadOnlyList<string> IpAddresses { get; }
    public int Port { get; }
    public int DevServerPort { get; }

    public string Url => BuildUrl(HostName, Port);
    public string DevServerUrl => BuildUrl(HostName, DevServerPort);

    public static string BuildUrl(string host, int port) => $"http://{host.ToLowerInvariant()}:{port}";

    private static string ReadHostName()
    {
        try
        {
            var name = Dns.GetHostName();
            if (!string.IsNullOrWhiteSpace(name))
            {
                return name;
            }
        }
        catch (SocketException)
        {
            // Fallback unten
        }

        return Environment.MachineName;
    }

    private static string? ReadFullyQualifiedHostName(string hostName)
    {
        var domain = IPGlobalProperties.GetIPGlobalProperties().DomainName;
        return string.IsNullOrWhiteSpace(domain) ? null : $"{hostName}.{domain}";
    }

    private static IReadOnlyList<string> ReadIpAddresses() =>
        NetworkInterface.GetAllNetworkInterfaces()
            .Where(n => n.OperationalStatus == OperationalStatus.Up && n.NetworkInterfaceType != NetworkInterfaceType.Loopback)
            .SelectMany(n => n.GetIPProperties().UnicastAddresses)
            .Select(a => a.Address)
            .Where(a => a.AddressFamily == AddressFamily.InterNetwork && !IPAddress.IsLoopback(a))
            .Select(a => a.ToString())
            .Distinct()
            .ToList();
}
