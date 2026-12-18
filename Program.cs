using Microsoft.AspNetCore.Components.Web;
using Microsoft.AspNetCore.Components.WebAssembly.Hosting;
using ElDriving;
using ElDriving.Services;

var builder = WebAssemblyHostBuilder.CreateDefault(args);
builder.RootComponents.Add<App>("#app");
builder.RootComponents.Add<HeadOutlet>("head::after");

builder.Services.AddSingleton<ProgressService>();
builder.Services.AddSingleton<GhostStore>();
builder.Services.AddSingleton<LocalizationService>();

await builder.Build().RunAsync();
