import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { chromium, type BrowserContext, type Page } from "playwright";
import { fileURLToPath } from "node:url";
import {z} from "zod";
import {
    Course,
    CourseContentResponse,
    CourseListResponse,
    CourseModule,
    CourseTopic,
    CourseWrapper,
    Grade,
    TopicDetails
} from "./types.js";

const BRIGHTSPACE_BASE_URL = "https://avenue.cllmcmaster.ca";
const USER_AGENT = "brightspace-app/1.0";
const BROWSER_PROFILE_DIR = fileURLToPath(new URL("../.avenue-profile/", import.meta.url));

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

function formatCourseModule(module: CourseModule, level = 0): string {
    const indent = "  ".repeat(level);
    const lines = [
        `${indent}- ${module.Title || "Untitled module"} (module ID: ${module.ModuleId})`,
        `${indent}  Last modified: ${module.LastModifiedDate || "Unknown"}`,
    ];

    if (module.Topics.length > 0) {
        lines.push(`${indent}  Topics:`);
        lines.push(
            ...module.Topics.map((topic) => formatCourseTopic(topic, level + 2)),
        );
    }

    if (module.Modules.length > 0) {
        lines.push(`${indent}  Submodules:`);
        lines.push(
            ...module.Modules.map((submodule) =>
                formatCourseModule(submodule, level + 2),
            ),
        );
    }

    return lines.join("\n");
}

function formatCourseTopic(topic: CourseTopic, level: number): string {
    const indent = "  ".repeat(level);

    return [
        `${indent}- ${topic.Title || "Untitled topic"} (topic ID: ${topic.TopicId})`,
        `${indent}  Type: ${topic.TypeIdentifier || "Unknown"}`,
        `${indent}  URL: ${topic.Url || "Unknown"}`,
        `${indent}  Last modified: ${topic.LastModifiedDate || "Unknown"}`,
    ].join("\n");
}

function formatTopicDetails(topicDetails: TopicDetails) {
    return [
        `Description: ${topicDetails.Description.Text}`,
        `Url: ${topicDetails.Url}`,
        `Title: ${topicDetails.Title}`,
        `ShortTitle: ${topicDetails.ShortTitle}`,
        `LastModifiedDate: ${topicDetails.LastModifiedDate}`,
        `TopicType: ${topicDetails.TopicType}`,
        `Type: ${topicDetails.Type}`
    ].join("\n");
}

// Helper function for making NWS API requests
async function makeBrightspaceJsonRequest<T>(page: Page, url: string): Promise<T | null> {

    try {
        return page.evaluate(async ({ url, headers}) => {
            console.error("URL:", url);
            const response = await fetch(url, { headers });

            if (!response.ok) {
                throw new Error(`Avenue returned HTTP ${response.status}`);
            }

            return (await response.json()) as T;
        },
        { url, headers: { "User-Agent": USER_AGENT, Accept: "application/json" }})
    } catch (error) {
        console.error("Error making Brightspace JSON request:", error);
        return null;
    }
}

async function extractText(
    bytes: Uint8Array,
    contentType: string
): Promise<string> {
    const mime = contentType.split(";")[0].trim().toLowerCase();

    switch (mime) {
        case "application/pdf":
            return extractPdfText(bytes);
        case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
            return extractWordText(bytes);
        case "application/vnd.openxmlformats-officedocument.presentationml.presentation":
            return extractPowerPointText(bytes);
        case "text/plain":
            return new TextDecoder().decode(bytes);
        default:
            throw new Error(`Unsupported file type: ${mime}`);
    }
}

// TODO: Implement
function extractPdfText(bytes: Uint8Array): string {
    return "";
}

// TODO: Implement
function extractPowerPointText(bytes: Uint8Array): string {
    return "";
}

// TODO: Implement
function extractWordText(bytes: Uint8Array): string {
    return "";
}

interface BrightSpaceFileResponse {
    contentType: string | null;
    bytes: Uint8Array;
}
async function makeBrightspaceFileRequest(page: Page, url: string): Promise<BrightSpaceFileResponse | null> {
    try {
        const { contentType, bytes } = await page.evaluate(async ({ url, headers }) => {
            console.error("URL:", url);
            const response = await fetch(url, { headers });

            if (!response.ok) {
                throw new Error(`Avenue returned HTTP ${response.status}`);
            }

            const contentType = response.headers.get("content-type");
            const bytes = Array.from(new Uint8Array(await response.arrayBuffer()));
            return { contentType, bytes }
        },
        { url, headers: { "User-Agent": USER_AGENT, Accept: "*/*" }});

        const castedBytes = Uint8Array.from(bytes);
        return { contentType, bytes: castedBytes };
    } catch (error) {
        console.error('Error making Brightspace File Request', error);
        return null;
    }
}

async function getCourseListResponse(page: Page): Promise<CourseListResponse | null> {
    return await makeBrightspaceJsonRequest<CourseListResponse>(page, BRIGHTSPACE_BASE_URL + "/d2l/api/lp/1.64/enrollments/myenrollments/");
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

    server.registerTool(
        "get-grades",
        {
            description: "Get my grades for a course, given its name or course code",
            inputSchema: z.object({
                courseName: z.string().trim().min(1).describe("Full or partial course name or code"),
            }),
        },
        async ({ courseName }) => {
            const reply = (text: string, isError = false) => ({
                content: [{ type: "text" as const, text }],
                isError,
            });

            const courses = (await getCourseListResponse(page))?.Items?.map((c) => c.OrgUnit);
            if (!courses) return reply("Failed to retrieve courses", true);

            const query = courseName.toLowerCase();
            const matches = courses.filter((c) =>
                `${c.Name ?? ""} ${c.Code ?? ""}`.toLowerCase().includes(query),
            );

            const [course] = matches;
            if (!course) return reply(`No course matches "${courseName}`, true);
            if (matches.length > 1) {
                const options = matches.map((c) => `${c.Name} (${c.Code})`).join("\n");
                return reply(`Several courses match. Be more specific:\n${options}`, true);
            }

            const grades = await makeBrightspaceJsonRequest<
                Grade[]
            >(page, `/d2l/api/le/1.100/${course.Id}/grades/values/myGradeValues/`);
            if (!grades) return reply("Failed to retrieve grades", true);

            const lines = grades.map((g) => `${g.GradeObjectName}: ${g.DisplayedGrade}`);
            return reply(`Grades for ${course.Name}:\n\n${lines.join("\n") || "No grades posted"}`);
        },
    );

    server.registerTool(
        "get-course-content",
        {
            description: "Get a complete module/topic outline for a course including titles, IDs, and content types. Requires the Course Id returned by list-all-courses",
            inputSchema: z.object({
                courseId: z.string().trim().min(1).describe("The Id of the course"),
            }),
        },
        async ({ courseId }) => {
            const reply = (text: string, isError: boolean = false) => ({
                content: [{ type: "text" as const, text}],
                isError,
            });

            if (!courseId) return reply("No course Id provided.", true);

            const courseContentResponse = await makeBrightspaceJsonRequest<CourseContentResponse>(page, BRIGHTSPACE_BASE_URL + `/d2l/api/le/1.100/${courseId}/content/toc`);

            if (!courseContentResponse) return reply("Course content is empty or invalid", true);

            const formattedCourseContent = courseContentResponse.Modules.map((module) => formatCourseModule(module, 0)).join("\n");

            const courseContentText = `Formatted Course Content for courseId ${courseId}:\n\n${formattedCourseContent}`;
            return reply(courseContentText, false);
        },
    );

    server.registerTool(
        'read-course-topic',
        {
            description: "Get the details of a specific topic, including its file if the topic is a file. Requires the course Id returned by list-all-courses and the topic Id returned by get-course-content.",
            inputSchema: z.object({
                courseId: z.string().trim().min(1).describe("Course Id"),
                topicId: z.string().trim().min(1).describe("Topic Id")
            }),
        },
        async ({ courseId, topicId }) => {
            const reply = (text: string, isError: boolean = false) => ({
                content: [{ type: "text" as const, text}],
                isError,
            });

            if (!courseId || !topicId) return reply("Course Id or Topic Id was not provided.", true);

            const topicDetailsResponse = await makeBrightspaceJsonRequest<TopicDetails>(page, BRIGHTSPACE_BASE_URL + `/d2l/api/le/1.100/${courseId}/content/topics/${topicId}`);

            if (!topicDetailsResponse) return reply("The returned topic details was empty.", true);

            let topicFileBytes = null;
            let contentType = null;
            if (topicDetailsResponse.TopicType === 1) {
                const res = await makeBrightspaceFileRequest(page, BRIGHTSPACE_BASE_URL + `/d2l/api/le/1.100/${courseId}/content/topics/${topicId}/file`);
                if (res) {
                    topicFileBytes = res.bytes;
                    contentType = res.contentType;
                }
            }

            let extractedFileText = null;
            if (topicFileBytes && contentType) {
                extractedFileText = extractText(topicFileBytes, contentType);
            }

            let topicDetailsText = "Topic Details:\n\n" + formatTopicDetails(topicDetailsResponse);

            if (extractedFileText) {
                topicDetailsText += `\nExtracted File text for file of type ${contentType}:\n\n ${extractedFileText}`;
            }

            return reply(topicDetailsText, false);
        },
    )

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
