using System.Diagnostics.Metrics;

namespace Infrastructure.Services.Streaming;

public static class StreamingMetrics
{
    private static readonly Meter Meter = new("IPTV.Streaming");

    public static readonly Histogram<double> SourceResolutionDuration =
        Meter.CreateHistogram<double>("iptv.playback.source.resolve.duration", "ms");
    public static readonly Histogram<double> SourceSwitchDuration =
        Meter.CreateHistogram<double>("iptv.playback.source.switch.duration", "ms");
    public static readonly Counter<long> ExpiredSessions =
        Meter.CreateCounter<long>("iptv.playback.session.expired");
    public static readonly Counter<long> ExpiredSessionRequests =
        Meter.CreateCounter<long>("iptv.playback.session.expired_requests");
    public static readonly Histogram<double> SegmentDuration =
        Meter.CreateHistogram<double>("iptv.recording.segment.duration", "ms");
    public static readonly Counter<long> SegmentFailures =
        Meter.CreateCounter<long>("iptv.recording.segment.failures");
    public static readonly Histogram<double> ProxyDuration =
        Meter.CreateHistogram<double>("iptv.proxy.request.duration", "ms");
    public static readonly Histogram<double> ClientStartupDuration =
        Meter.CreateHistogram<double>("iptv.playback.client.startup.duration", "ms");
    public static readonly Counter<long> ClientPlaybackErrors =
        Meter.CreateCounter<long>("iptv.playback.client.errors");
}
