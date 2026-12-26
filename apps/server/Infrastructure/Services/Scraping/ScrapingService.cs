using Domain.Entities;
using AngleSharp;
using System.Text.RegularExpressions;


namespace Infrastructure.Services.Scraping
{
    public static class ScrapingService
    {
        public static async Task<string?> ExtractElementText(string html, string selector)
        {
            var config = Configuration.Default;
            using var context = BrowsingContext.New(config);
            using var document = await context.OpenAsync(req => req.Content(html));
            var element = document.QuerySelector(selector);
            return element?.TextContent;
        }

        public static async Task<List<string>> ExtractAllElementsText(string html, string selector)
        {
            var config = Configuration.Default;
            using var context = BrowsingContext.New(config);
            using var document = await context.OpenAsync(req => req.Content(html));
            var elements = document.QuerySelectorAll(selector);
            return elements.Select(e => e.TextContent).ToList();
        }

        public static string? ExtractWithRegex(string html, string pattern, int groupIndex = 1)
        {
            var regex = new Regex(pattern, RegexOptions.Compiled);
            var match = regex.Match(html);
            return (match.Success && match.Groups.Count > groupIndex) ? match.Groups[groupIndex].Value : null;
        }

        public static async Task<string> GetLastRedirectedUrl(string url)
        {
            using var client = new HttpClient();
            client.DefaultRequestHeaders.Add("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/58.0.3029.110 Safari/537.3");
            client.DefaultRequestHeaders.Add("Referer", "https://redirectdetective.com/");

            var values = new Dictionary<string, string>
            {
                { "w", url },
                { "f", "false" }
            };

            var content = new FormUrlEncodedContent(values);
            var response = await client.PostAsync("https://redirectdetective.com/ld.px", content);
            var responseContent = await response.Content.ReadAsStringAsync();

            var config = Configuration.Default;
            using var context = BrowsingContext.New(config);
            using var document = await context.OpenAsync(req => req.Content(responseContent));

            var links = document.QuerySelectorAll("a.tooltips");
            var lastLink = links.LastOrDefault()?.GetAttribute("href");

            return lastLink?.Trim().Replace("\n", "").Replace("\r", "") ?? url;
        }

    }
}
