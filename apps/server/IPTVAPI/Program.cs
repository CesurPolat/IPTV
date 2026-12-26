using Persistence;
using Infrastructure;
using Application.Abstractions;
using Application.Helpers;
using Application.Services;
using IPTVAPI.Hubs;
using IPTVAPI.Hubs.Archillect;
using IPTVAPI.Application.Abstractions;
using IPTVAPI.Services;

var builder = WebApplication.CreateBuilder(args);
var apiReady = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);

if (builder.Environment.IsDevelopment())
{
    builder.Configuration
        .AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: true)
        .AddEnvironmentVariables();
}

// Add services to the container.

builder.Services.AddControllers();
builder.Services.AddSignalR();
builder.Services.AddMemoryCache();
builder.Services.AddHttpClient();
builder.Services.AddHostedService<RecordingCleanupHostedService>();
builder.Services.AddHostedService<ChannelLinkRefreshHostedService>();
builder.Services.AddHostedService(services => ActivatorUtilities.CreateInstance<AutoRecordingHostedService>(services, apiReady.Task));
// Learn more about configuring Swagger/OpenAPI at https://aka.ms/aspnetcore/swashbuckle
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();

// Register application services and repositories
builder.Services.AddPersistence();
builder.Services.AddInfrastructure(builder.Configuration);
builder.Services.AddTransient<IIPTVService, IPTVService>();

// Register the ArchillectBroadcaster as a singleton
builder.Services.AddSingleton<IArchillectBroadcaster, ArchillectBroadcaster>();

//Configure CORS to allow all origins, methods, and headers
builder.Services.AddCors(options =>
{
    options.AddPolicy("AllowAll",
        policy => policy
            .SetIsOriginAllowed(_ => true)
            .AllowAnyMethod()
            .AllowAnyHeader()
            .AllowCredentials());
});

Directory.CreateDirectory("FileStorage");

var app = builder.Build();
app.Lifetime.ApplicationStarted.Register(() =>
{
    var baseUrl = app.Urls.First();

    if(!baseUrl.EndsWith('/'))
        baseUrl += '/';

    baseUrl = baseUrl.Replace(":80", "");
    baseUrl = baseUrl.Replace(":443", "");

    baseUrl = baseUrl.Replace("http://", "https://");

    ConfigHelper.APIUrl = baseUrl;
    ConfigHelper.FlareSolverrUrl = builder.Configuration["FlareSolverrUrl"] ?? string.Empty;
    ConfigHelper.BrowserWSEndpoint = builder.Configuration["BrowserWSEndpoint"] ?? string.Empty;

    ConfigHelper.Urls = app.Urls.ToList();

    apiReady.SetResult();
});

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseHttpsRedirection();

app.UseCors("AllowAll");

app.UseAuthorization();

app.MapHub<TestHub>("/testHub");
app.MapHub<ArchillectTVHub>("/archillectTVHub");

app.MapControllers();

app.Run();
