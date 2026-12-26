using System.Net.Http;
using System.Diagnostics;
using System.Text;
using System.Text.Json;
using System.Web;
using AngleSharp;
using Application.Abstractions;
using Application.Helpers;
using Domain.Entities;
using Infrastructure.Services.Proxy;
using Infrastructure.Services.Streaming;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;

namespace Infrastructure.Services.Scraping;

public sealed class ChannelSourceResolver(ILogger<ChannelSourceResolver>? logger = null) : IChannelSourceResolver
{
    public async Task<string> ResolveAsync(Content channel, CancellationToken cancellationToken = default)
    {
        var start = Stopwatch.GetTimestamp();
        var outcome = "success";
        try
        {
            return await ResolveSourceAsync(channel, cancellationToken);
        }
        catch (Exception error)
        {
            outcome = "failure";
            if (!cancellationToken.IsCancellationRequested)
                (logger ?? NullLogger<ChannelSourceResolver>.Instance).LogWarning(
                    "Channel source resolution failed for {ChannelId} with {ErrorType} after {ElapsedMs} ms",
                    channel.ChannelId, error.GetType().Name, Stopwatch.GetElapsedTime(start).TotalMilliseconds);
            throw;
        }
        finally
        {
            if (!cancellationToken.IsCancellationRequested)
                StreamingMetrics.SourceResolutionDuration.Record(Stopwatch.GetElapsedTime(start).TotalMilliseconds,
                    new("outcome", outcome), new("provider", "channel"));
        }
    }

    private static async Task<string> ResolveSourceAsync(Content channel, CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        var source = JsonSerializer.SerializeToElement(channel.Source);
        var definition = source.Deserialize<ScriptableClasses>()
            ?? throw new InvalidOperationException("Channel source definition is missing.");

        var url = definition.ScriptableType switch
        {
            ScriptableClassType.Value => source.Deserialize<ValueClass>()?.Value
                ?? throw new InvalidOperationException("Invalid ValueClass data"),
            ScriptableClassType.HTML => await ResolveHtmlAsync(source.Deserialize<HTMLScrapingClass>()
                ?? throw new InvalidOperationException("Invalid HTMLScrapingClass data"), cancellationToken),
            ScriptableClassType.API => await ResolveApiAsync(source.Deserialize<APIResponseClass>()
                ?? throw new InvalidOperationException("Invalid APIResponseClass data"), cancellationToken),
            _ => throw new NotImplementedException($"Unknown ScriptableType: {definition.ScriptableType}")
        };

        return definition.IsProxyChannelEnabled
            ? $"{ConfigHelper.APIUrl}Proxy/{HttpUtility.UrlEncode(url, Encoding.UTF8)}"
            : url;
    }

    private static async Task<string> ResolveApiAsync(APIResponseClass input, CancellationToken cancellationToken)
    {
        using var handler = new HttpClientHandler();
        if (input.IsProxyEnabled)
            handler.GetProxy();

        var method = input.RequestType switch
        {
            RequestType.GET => HttpMethod.Get,
            RequestType.POST => HttpMethod.Post,
            RequestType.PUT => HttpMethod.Put,
            RequestType.DELETE => HttpMethod.Delete,
            _ => throw new NotImplementedException($"Unknown RequestType: {input.RequestType}")
        };

        using var client = new HttpClient(handler, disposeHandler: false);
        if (input.Headers is not null)
        {
            foreach (var header in input.Headers)
                client.DefaultRequestHeaders.Add(header.Key, header.Value);
        }

        using var request = new HttpRequestMessage(method, input.Url);
        if (method == HttpMethod.Post || method == HttpMethod.Put)
            request.Content = new StringContent(input.Body ?? string.Empty, Encoding.UTF8, "application/json");

        using var response = await client.SendAsync(request, cancellationToken);
        var result = await response.Content.ReadAsStringAsync(cancellationToken);
        if (input.SelectPropertyClass is null)
            return result;

        using var document = JsonDocument.Parse(result);
        return ReadProperty(input.SelectPropertyClass, document.RootElement)
            ?? throw new InvalidOperationException("Url not found");
    }

    private static async Task<string> ResolveHtmlAsync(HTMLScrapingClass input, CancellationToken cancellationToken)
    {
        using var context = BrowsingContext.New(Configuration.Default.WithDefaultLoader());
        using var document = await context.OpenAsync(input.Url, cancellationToken);

        var result = document.Body!.InnerHtml;
        if (input.SplitableClasses is not null)
        {
            foreach (var part in input.SplitableClasses)
                result = result.Split(part.Separator)[part.Index];
        }

        return result;
    }

    private static string? ReadProperty(SelectPropertyClass selection, JsonElement element)
    {
        var property = element.GetProperty(selection.PropertyName);
        return selection.Type switch
        {
            PropertyType.Object => selection.NextProperty is { } next ? ReadProperty(next, property) : property.ToString(),
            PropertyType.String => property.GetString(),
            PropertyType.Boolean => property.GetBoolean().ToString(),
            PropertyType.Int32 => property.GetInt32().ToString(),
            _ => throw new NotImplementedException()
        };
    }
}
