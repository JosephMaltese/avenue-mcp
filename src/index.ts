import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { chromium, type BrowserContext, type Page } from "playwright";
import { fileURLToPath } from "node:url";
import {z} from "zod";

const BRIGHTSPACE_BASE_URL = "https://avenue.cllmcmaster.ca";
const USER_AGENT = "brightspace-app/1.0";
const BROWSER_PROFILE_DIR = fileURLToPath(new URL("../.avenue-profile/", import.meta.url));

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
    const context = await chromium.launchPersistentContext(BROWSER_PROFILE_DIR, {
        headless: false,
    });

    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(BRIGHTSPACE_BASE_URL);
    return { context, page };
}

function formatCourse(course: Course): string {
    return [
        `Id: ${course.Id || "Unknown"}`,
        `Name: ${course.Name || "Unknown"}`,
        `Code: ${course.Code || "Unknown"}`
    ].join("\n");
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
    return await makeBrightspaceRequest<CourseListResponse>(page, BRIGHTSPACE_BASE_URL + "/d2l/api/lp/1.64/enrollments/myenrollments/");
}


// Build a server instance and register its tools. serveStdio calls this
// whenever it needs an instance, so every call must return a fresh one.
function createServer(page: Page) {
    const server = new McpServer({
        name: "avenue",
        version: "1.0.0",
    });

    server.registerTool(
        "list-all-courses",
        {
            description: "Get the list of all courses you've ever been enrolled in",
            inputSchema: z.object({}),
        },
        async (_args: Record<string, never>, _ctx) => {
            const courseListFetchError = {
                content: [
                    {
                        type: "text" as const,
                        text: "Failed to retrieve alerts data",
                    }
                ],
                isError: true,
            };
            const courseListResponse = await getCourseListResponse(page);
            if (!courseListResponse) {
                return courseListFetchError;
            }

            const courseListItems = courseListResponse?.Items;

            if (!courseListItems) {
                return courseListFetchError;
            }

            const courseList = courseListItems.map((course: CourseWrapper) => course.OrgUnit);
            const formattedCourses = courseList.map(formatCourse);
            const coursesText = `All courses:\n\n${formattedCourses.join("\n")}`;

            return {
                content: [
                    {
                        type: "text" as const,
                        text: coursesText,
                    },
                ],
            };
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

const { context, page } = await openAvenue();

console.error("Sign in to Avenue in the browser window...");
await page.waitForURL(
    url =>
        url.hostname === "avenue.cllmcmaster.ca" &&
        (url.pathname === "/d2l/home" || url.pathname.startsWith("/d2l/home/")),
    { timeout: 0 },
);

const handle = serveStdio(() => createServer(page), {
    onerror: (error) => console.error("Avenue MCP Server error:", error),
});
console.error("Avenue MCP Server running on stdio");

async function shutdown() {
    await handle.close();
    await context.close();
}

process.once("SIGINT", () => void shutdown());
process.once("SIGTERM", () => void shutdown());
