FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY *.csproj ./
COPY Platform/VinaCore.Core/*.csproj ./Platform/VinaCore.Core/
RUN dotnet restore MiniRBAC.csproj
COPY . .
RUN dotnet publish MiniRBAC.csproj -c Release -p:LangVersion=12.0 -o /app/publish -p:UseAppHost=false
FROM mcr.microsoft.com/dotnet/aspnet:8.0
RUN apt-get update && apt-get install -y --no-install-recommends libfontconfig1 fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/publish ./
ENV DOTNET_hostBuilder__reloadConfigOnChange=false \
    DOTNET_PROCESSOR_COUNT=1 \
    DOTNET_GCServer=0 \
    DOTNET_GCHeapHardLimit=0x10000000 \
    DOTNET_TieredPGO=0
EXPOSE 8080
ENTRYPOINT ["dotnet", "MiniRBAC.dll"]
