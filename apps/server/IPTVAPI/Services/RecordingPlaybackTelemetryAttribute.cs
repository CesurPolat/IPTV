using System.Diagnostics;
using Infrastructure.Services.Streaming;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.AspNetCore.Mvc.Infrastructure;

namespace IPTVAPI.Services;

[AttributeUsage(AttributeTargets.Method)]
public sealed class RecordingPlaybackTelemetryAttribute : Attribute, IAsyncActionFilter
{
    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        var start = Stopwatch.GetTimestamp();
        var executed = await next();
        if (context.HttpContext.RequestAborted.IsCancellationRequested)
            return;

        var status = (executed.Result as IStatusCodeActionResult)?.StatusCode ?? context.HttpContext.Response.StatusCode;
        var failed = executed.Exception is not null || status >= 400;
        var elapsedMs = Stopwatch.GetElapsedTime(start).TotalMilliseconds;
        StreamingMetrics.ProxyDuration.Record(elapsedMs,
            new("outcome", failed ? "failure" : "success"), new("transport", "recording"));
        if (failed)
        {
            var logger = context.HttpContext.RequestServices.GetRequiredService<ILogger<RecordingPlaybackTelemetryAttribute>>();
            logger.Log(executed.Exception is not null || status >= 500 ? LogLevel.Warning : LogLevel.Debug,
                "Recorded playback read failed with HTTP {HttpStatus} and {ErrorType} after {ElapsedMs} ms",
                executed.Exception is null ? status : 500, executed.Exception?.GetType().Name, elapsedMs);
        }
    }
}
