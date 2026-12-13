import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { chromium, type BrowserContext, type Page } from "playwright";
import { z } from "zod";

const BRIGHTSPACE_BASE_URL = "https://avenue.cllmcmaster.ca";
const USER_AGENT = "brightspace-app/1.0";

interface CourseListResponse {
    PagingInfo?: any;
    Items?: CourseWrapper[];
}

interface CourseWrapper {
    OrgUnit: Course
}

interface Course {
    Id?: string;
    Name?: string;
    Code?: string;
}

async function openAvenue(): Promise<{ context: BrowserContext; page: Page }> {
    const context = await chromium.launchPersistentContext(".avenue-profile", {
        headless: false,
    });

    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(BRIGHTSPACE_BASE_URL);
    return { context, page };
}

// Helper function for making NWS API requests
async function makeBrightspaceRequest<T>(page: Page, url: string): Promise<T | null> {

    try {
        return page.evaluate(async ({ url, headers}) => {
            console.log("URL:", url);
            const response = await fetch(url, { headers });

            if (!response.ok) {
                throw new Error(`Avenue returned HTTP ${response.status}`);
            }

            return (await response.json()) as T;
        },
        { url, headers: {"User-Agent": USER_AGENT, Accept: "application/json" }})
    } catch (error) {
        console.error("Error making Brightspace request:", error);
        return null;
    }
}

async function getCourseListResponse(page: Page): Promise<CourseListResponse | null> {
    return await makeBrightspaceRequest<CourseListResponse>(page, "/d2l/api/lp/1.64/enrollments/myenrollments/");
}

interface AlertFeature {
    properties: {
        event?: string;
        areaDesc?: string;
        severity?: string;
        status?: string;
        headline?: string;
    };
}

// Format alert data
function formatAlert(feature: AlertFeature): string {
    const props = feature.properties;
    return [
        `Event: ${props.event || "Unknown"}`,
        `Area: ${props.areaDesc || "Unknown"}`,
        `Severity: ${props.severity || "Unknown"}`,
        `Status: ${props.status || "Unknown"}`,
        `Headline: ${props.headline || "No headline"}`,
        "---",
    ].join("\n");
}

interface ForecastPeriod {
    name?: string;
    temperature?: number;
    temperatureUnit?: string;
    windSpeed?: string;
    windDirection?: string;
    shortForecast?: string;
}

interface AlertsResponse {
    features: AlertFeature[];
}

interface PointsResponse {
    properties: {
        forecast?: string;
    };
}

interface ForecastResponse {
    properties: {
        periods: ForecastPeriod[];
    };
}


// Build a server instance and register its tools. serveStdio calls this
// whenever it needs an instance, so every call must return a fresh one.
function createServer() {
    const server = new McpServer({
        name: "weather",
        version: "1.0.0",
    });

    server.registerTool(
        "list-courses",
        {
            description: "Get weather alerts for a state",
            inputSchema: z.object({
                state: z
                    .string()
                    .length(2)
                    .describe("Two-letter state code (e.g. CA, NY)"),
            }),
        },
        async ({ state }) => {
            const stateCode = state.toUpperCase();
            const alertsUrl = `${BRIGHTSPACE_BASE_URL}/d2l/api/lp/1.64/enrollments/myenrollments/`;
            //const alertsData = await makeBrightspaceRequest<AlertsResponse>(alertsUrl);

            // if (!alertsData) {
            //     return {
            //         content: [
            //             {
            //                 type: "text",
            //                 text: "Failed to retrieve alerts data",
            //             },
            //         ],
            //         isError: true,
            //     };
            // }

            // const features = alertsData.features || [];
            // if (!features.length) {
            //     return {
            //         content: [
            //             {
            //                 type: "text",
            //                 text: `No active alerts for ${stateCode}`,
            //             },
            //         ],
            //     };
            // }

            // const formattedAlerts = features.map(formatAlert);
            // const alertsText = `Active alerts for ${stateCode}:\n\n${formattedAlerts.join("\n")}`;

            // return {
            //     content: [
            //         {
            //             type: "text",
            //             text: alertsText,
            //         },
            //     ],
            // };
            return {
                content: []
            }
        },
    );

    // server.registerTool(
    //     "get_forecast",
    //     {
    //         description: "Get weather forecast for a location",
    //         inputSchema: z.object({
    //             latitude: z
    //                 .number()
    //                 .min(-90)
    //                 .max(90)
    //                 .describe("Latitude of the location"),
    //             longitude: z
    //                 .number()
    //                 .min(-180)
    //                 .max(180)
    //                 .describe("Longitude of the location"),
    //         }),
    //     },
    //     async ({ latitude, longitude }) => {
    //         // Get grid point data
    //         const pointsUrl = `${NWS_API_BASE}/points/${latitude.toFixed(4)},${longitude.toFixed(4)}`;
    //         const pointsData = await makeNWSRequest<PointsResponse>(pointsUrl);
    //
    //         if (!pointsData) {
    //             return {
    //                 content: [
    //                     {
    //                         type: "text",
    //                         text: `Failed to retrieve grid point data for coordinates: ${latitude}, ${longitude}. This location may not be supported by the NWS API (only US locations are supported).`,
    //                     },
    //                 ],
    //                 isError: true,
    //             };
    //         }
    //
    //         const forecastUrl = pointsData.properties?.forecast;
    //         if (!forecastUrl) {
    //             return {
    //                 content: [
    //                     {
    //                         type: "text",
    //                         text: "Failed to get forecast URL from grid point data",
    //                     },
    //                 ],
    //                 isError: true,
    //             };
    //         }
    //
    //         // Get forecast data
    //         const forecastData = await makeNWSRequest<ForecastResponse>(forecastUrl);
    //         if (!forecastData) {
    //             return {
    //                 content: [
    //                     {
    //                         type: "text",
    //                         text: "Failed to retrieve forecast data",
    //                     },
    //                 ],
    //                 isError: true,
    //             };
    //         }
    //
    //         const periods = forecastData.properties?.periods || [];
    //         if (periods.length === 0) {
    //             return {
    //                 content: [
    //                     {
    //                         type: "text",
    //                         text: "No forecast periods available",
    //                     },
    //                 ],
    //                 isError: true,
    //             };
    //         }
    //
    //         // Format forecast periods
    //         const formattedForecast = periods.map((period: ForecastPeriod) =>
    //             [
    //                 `${period.name || "Unknown"}:`,
    //                 `Temperature: ${period.temperature ?? "Unknown"}°${period.temperatureUnit || "F"}`,
    //                 `Wind: ${period.windSpeed || "Unknown"} ${period.windDirection || ""}`,
    //                 `${period.shortForecast || "No forecast available"}`,
    //                 "---",
    //             ].join("\n"),
    //         );
    //
    //         const forecastText = `Forecast for ${latitude}, ${longitude}:\n\n${formattedForecast.join("\n")}`;
    //
    //         return {
    //             content: [
    //                 {
    //                     type: "text",
    //                     text: forecastText,
    //                 },
    //             ],
    //         };
    //     },
    // );

    return server;
}


serveStdio(createServer, {
    onerror: (error) => console.error("Weather MCP Server error:", error),
});
console.error("Weather MCP Server running on stdio");

// const { context, page } = await openAvenue();
//
// console.error("Sign in to Avenue in the browser window...");
// await page.waitForURL(
//     url =>
//         url.hostname === "avenue.cllmcmaster.ca" &&
//         (url.pathname === "/d2l/home" || url.pathname.startsWith("/d2l/home/")),
//     { timeout: 0 },
// );
//
// const courses = await makeBrightspaceRequest<any>(page, "/d2l/api/lp/1.64/enrollments/myenrollments/");
// console.error(JSON.stringify(courses, null, 2));
// await context.close();
