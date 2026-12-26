using Domain.Entities;
using Infrastructure.Services.Scraping;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.VisualStudio.TestTools.UnitTesting;

namespace Shortizle.Tests;

[TestClass]
public class ChannelSourceResolverTests
{
    [TestMethod]
    public async Task ResolvesFixedApiAndHtmlSources()
    {
        const string playlist = "https://example.invalid/playlist.m3u8";
        var resolver = new ChannelSourceResolver();
        Assert.AreEqual(playlist, await resolver.ResolveAsync(new Content
        {
            Source = new { ScriptableType = ScriptableClassType.Value, Value = playlist }
        }));

        await using var app = WebApplication.CreateBuilder().Build();
        app.Urls.Add("http://127.0.0.1:0");
        app.MapGet("/lookup", () => Results.Json(new { stream = new { url = playlist } }));
        app.MapGet("/page", () => Results.Content($"<html><body>stream: {playlist};</body></html>", "text/html"));
        await app.StartAsync();
        var address = app.Urls.Single();

        Assert.AreEqual(playlist, await resolver.ResolveAsync(new Content
        {
            Source = new APIResponseClass
            {
                ScriptableType = ScriptableClassType.API, Url = address + "/lookup", RequestType = RequestType.GET,
                SelectPropertyClass = new SelectPropertyClass
                {
                    Type = PropertyType.Object, PropertyName = "stream",
                    NextProperty = new SelectPropertyClass { Type = PropertyType.String, PropertyName = "url" }
                }
            }
        }));

        Assert.AreEqual(playlist, await resolver.ResolveAsync(new Content
        {
            Source = new HTMLScrapingClass
            {
                ScriptableType = ScriptableClassType.HTML, Url = address + "/page",
                SplitableClasses = [
                    new SplitableClass { Separator = "stream: ", Index = 1 },
                    new SplitableClass { Separator = ";", Index = 0 }
                ]
            }
        }));
    }
}
