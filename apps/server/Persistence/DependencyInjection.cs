using Application.Repositories;
using Persistence.Repositories;
using Microsoft.Extensions.DependencyInjection;

namespace Persistence
{
    public static class DependencyInjection
    {
        public static void AddPersistence(this IServiceCollection services)
        {
            services.AddScoped<IContentRepository, ContentRepository>();
        }
    }
}
