using Infrastructure.Services.Streaming;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace IPTVAPI.Controllers;

[ApiController]
[Route("telemetry/playback")]
[EnableRateLimiting("playback-telemetry")]
public sealed class PlaybackTelemetryController(ILogger<PlaybackTelemetryController> logger) : ControllerBase
{
    public sealed record PlaybackEvent(string Surface, string Outcome, double? ElapsedMs, int? ErrorCode);

    [HttpPost]
    [RequestSizeLimit(1024)]
    public IActionResult Report(PlaybackEvent report)
    {
        if (report.Surface is not ("series" or "tv" or "radio") ||
            report.Outcome is not ("frame" or "playing" or "error"))
            return BadRequest();

        if (report.ElapsedMs is double elapsed)
        {
            if (!double.IsFinite(elapsed) || elapsed is < 0 or > 300000)
                return BadRequest();
            StreamingMetrics.ClientStartupDuration.Record(elapsed,
                new("surface", report.Surface), new("outcome", report.Outcome));
        }
        else if (report.Outcome != "error")
        {
            return BadRequest();
        }

        if (report.Outcome == "error")
        {
            var code = report.ErrorCode is >= 1 and <= 4 ? report.ErrorCode.Value : 0;
            StreamingMetrics.ClientPlaybackErrors.Add(1, new("surface", report.Surface), new("error_code", code));
            logger.LogWarning("Client playback failed on {Surface} with media code {ErrorCode}; startup duration {ElapsedMs} ms",
                report.Surface, code, report.ElapsedMs);
        }
        return NoContent();
    }
}
