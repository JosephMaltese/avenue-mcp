import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { chromium, type BrowserContext, type Page } from "playwright";
import { fileURLToPath } from "node:url";
import {z} from "zod";
import {
    Assignment,
    CourseContentResponse,
    CourseListResponse,
    CourseAnnouncement,
    CourseWrapper,
    Grade,
    TopicDetails
} from "./types.js";
import {extractText} from "./extractors.js";
import {
    formatAssignment,
    formatCourse,
    formatCourseAnnouncement,
    formatCourseModule,
    formatTopicDetails
} from "./formatters.js";

const BRIGHTSPACE_BASE_URL = "https://avenue.cllmcmaster.ca";
const USER_AGENT = "brightspace-app/1.0";
const BROWSER_PROFILE_DIR = fileURLToPath(new URL("../.avenue-profile/", import.meta.url));
const FILE_TOPIC_TYPE = 1;

async function openAvenue(): Promise<{ context: BrowserContext; page: Page }> {
    const context = await chromium.launchPersistentContext(BROWSER_PROFILE_DIR, {
        headless: false,
    });

    const page = context.pages()[0] ?? await context.newPage();
    await page.goto(BRIGHTSPACE_BASE_URL);
    return { context, page };
}

// Helper function for making NWS API requests
async function makeBrightspaceJsonRequest<T>(page: Page, url: string): Promise<T | null> {

    try {
        return await page.evaluate(async ({ url, headers}) => {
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

interface BrightSpaceFileResponse {
    contentType: string | null;
    bytes: Uint8Array;
    fileName: string | null;
}
async function makeBrightspaceFileRequest(page: Page, url: string): Promise<BrightSpaceFileResponse | null> {
    try {
        const { contentType, bytes, fileName } = await page.evaluate(async ({ url, headers }) => {
            console.error("URL:", url);
            const response = await fetch(url, { headers });

            if (!response.ok) {
                throw new Error(`Avenue returned HTTP ${response.status}`);
            }

            const contentType = response.headers.get("content-type");
            const fileName = response.headers.get("content-disposition");
            const bytes = Array.from(new Uint8Array(await response.arrayBuffer()));
            return { contentType, bytes, fileName }
        },
        { url, headers: { "User-Agent": USER_AGENT, Accept: "*/*" }});

        const castedBytes = Uint8Array.from(bytes);
        return { contentType, bytes: castedBytes, fileName };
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
        "list-all-assignments",
        {
            description: "Get the list of all assignments for a course, given its course Id. Requires the Id of the course returned by list-all-courses.",
            inputSchema: z.object({
                courseId: z.string().trim().min(1).describe("Course Id"),
            }),
        },
        async ({ courseId }) => {
            const reply = (text: string, isError = false) => ({
                content: [{ type: "text" as const, text }],
                isError,
            });

            if (!courseId) return reply("No course Id provided", true);

            const assignments = await makeBrightspaceJsonRequest<Assignment[]>(
                page, 
                BRIGHTSPACE_BASE_URL + `/d2l/api/le/1.100/${courseId}/dropbox/folders/`,
            );
            if (!assignments) return reply("Failed to retrieve assignments", true);
            
            const formattedAssignments = assignments.map(formatAssignment);
            const assignmentsText = `All assignments:\n\n${formattedAssignments.join("\n")}`;

            return reply(assignmentsText);
        },
    );

    server.registerTool(
        "read-assignment-attachments",
        {
            description: "Reads the attachments of an assignment, given its course Id and assignment Id. Requires the Id of the course returned by list-all-courses and the Id of the assignment returned by list-all-assignments",
            inputSchema: z.object({
                courseId: z.string().trim().min(1).describe("Course Id"),
                assignmentId: z.string().trim().min(1).describe("Assignment Id"),
            }),
        },
        async ({ courseId, assignmentId }) => {
            const reply = (text: string, isError = false) => ({
                content: [{ type: "text" as const, text }],
                isError,
            });

            if (!courseId || !assignmentId) return reply("Course Id or Assignment Id was not provided", true);

            const assignment = await makeBrightspaceJsonRequest<Assignment>(
                page,
                BRIGHTSPACE_BASE_URL + `/d2l/api/le/1.100/${courseId}/dropbox/folders/${assignmentId}`,
            );
            if (!assignment) return reply("Failed to retrieve assignment", true);

            let assignmentText = formatAssignment(assignment);

            for (const attachment of assignment.Attachments) {
                const res = await makeBrightspaceFileRequest(
                    page, 
                    BRIGHTSPACE_BASE_URL + `/d2l/api/le/1.100/${courseId}/dropbox/folders/${assignmentId}/attachments/${attachment.FileId}`
                );
                if (res) {
                    let extractedFileText = null;
                    if (res.bytes && res.contentType) {
                        try {
                            extractedFileText = await extractText(res.bytes, res.contentType);
                        } catch (error) {
                            console.error(`Failed to extract file text from attachment '${attachment.FileName}': ${String(error)}`);
                            continue;
                        }
                    }
                    
                    if (extractedFileText) {
                        if (res.fileName) {
                            assignmentText += `\nExtracted File text for file '${res.fileName}' of type ${res.contentType}:\n\n`;
                        } else {
                            assignmentText += `\nExtracted File text for file of type ${res.contentType}:\n\n`;
                        }
                        assignmentText += `${extractedFileText}`;
                    }
                } else {
                    console.error(`Failed to download attachment '${attachment.FileName}'.`);
                    continue;
                }   
            }

            return reply(assignmentText);
        },
    );

    server.registerTool(
        "get-grades",
        {
            description: "Get the grades for a course, given its course Id. Requires the Id of the course returned by list-all-courses.",
            inputSchema: z.object({
                courseId: z.string().trim().min(1).describe("Course Id"),
            }),
        },
        async ({ courseId }) => {
            const reply = (text: string, isError = false) => ({
                content: [{ type: "text" as const, text }],
                isError,
            });

            if (!courseId) return reply("No course Id provided", true);

            const grades = await makeBrightspaceJsonRequest<
                Grade[]
            >(page, BRIGHTSPACE_BASE_URL + `/d2l/api/le/1.100/${courseId}/grades/values/myGradeValues/`);
            if (!grades) return reply("Failed to retrieve grades", true);

            const lines = grades.map((g) => `${g.GradeObjectName}: ${g.DisplayedGrade}`);
            return reply(`Grades for course with Id ${courseId}:\n\n${lines.join("\n") || "No grades posted"}`);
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
            let fileName = null;
            if (topicDetailsResponse.TopicType === FILE_TOPIC_TYPE) {
                const res = await makeBrightspaceFileRequest(page, BRIGHTSPACE_BASE_URL + `/d2l/api/le/1.100/${courseId}/content/topics/${topicId}/file`);
                if (res) {
                    topicFileBytes = res.bytes;
                    contentType = res.contentType;
                    fileName = res.fileName;
                } else {
                    return reply("Failed to download the topic file.", true);
                }
            }

            let extractedFileText = null;
            if (topicFileBytes && contentType) {
                try {
                    extractedFileText = await extractText(topicFileBytes, contentType);
                } catch (error) {
                    return reply(
                        `Failed to extract file text: ${String(error)}`,
                        true
                    );
                }
            }

            let topicDetailsText = "Topic Details:\n\n" + formatTopicDetails(topicDetailsResponse);

            if (extractedFileText) {
                if (fileName) {
                    topicDetailsText += `\nExtracted File text for file '${fileName}' of type ${contentType}:\n\n`;
                } else {
                    topicDetailsText += `\nExtracted File text for file of type ${contentType}:\n\n`;
                }
                topicDetailsText += extractedFileText;
            }

            return reply(topicDetailsText, false);
        },
    );

    server.registerTool(
        'read-course-announcements',
        {
            description: "Get a list of all the announcements for a given course, any any related attachment details. Requires the course Id returned by list-all-courses.",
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

            const courseAnnouncementsResponse = await makeBrightspaceJsonRequest<CourseAnnouncement[]>(page, BRIGHTSPACE_BASE_URL + `/d2l/api/le/1.100/${courseId}/news/`);

            if (!courseAnnouncementsResponse) return reply("Course announcements response is empty or invalid", true);

            const formattedCourseAnnouncements = courseAnnouncementsResponse.map(formatCourseAnnouncement).join("\n");

            const courseAnnouncementsText = `Formatted Course Announcements for courseId ${courseId}:\n\n${formattedCourseAnnouncements}`;
            return reply(courseAnnouncementsText, false);
        },
    )

    server.registerTool(
        'read-announcement-attachment',
        {
            description: "Get a specific attachment file for a given announcement. Requires the announcement Id and file Id returned by read-course-announcements and the courseId returned by list-all-courses.",
            inputSchema: z.object({
                courseId: z.string().trim().min(1).describe("Course Id"),
                announcementId: z.string().trim().min(1).describe("Announcement Id"),
                fileId: z.string().trim().min(1).describe("File Id")
            }),
        },
        async ({ courseId, announcementId, fileId }) => {
            const reply = (text: string, isError: boolean = false) => ({
                content: [{ type: "text" as const, text}],
                isError,
            });

            if (!announcementId || !fileId) return reply("fileId or announcementId not provided.", true);

            let announcementFileBytes = null;
            let contentType = null;
            let fileName = null;

            const fileData = await makeBrightspaceFileRequest(page, BRIGHTSPACE_BASE_URL + `/d2l/api/le/1.100/${courseId}/news/${announcementId}/attachments/${fileId}`);
            if (fileData) {
                announcementFileBytes = fileData.bytes;
                contentType = fileData.contentType;
                fileName = fileData.fileName;
            } else {
                return reply("Failed to download the announcement attachment file.", true);
            }

            let extractedFileText = null;
            if (announcementFileBytes && contentType) {
                try {
                    extractedFileText = await extractText(announcementFileBytes, contentType);
                } catch (error) {
                    return reply(
                        `Failed to extract file text: ${String(error)}`,
                        true
                    );
                }
            }

            let attachmentFileText = "";
            if (fileName) {
                attachmentFileText += `\nExtracted File text for file '${fileName}' of type ${contentType}:\n\n`;
            } else {
                attachmentFileText += `\nExtracted File text for file of type ${contentType}:\n\n`;
            }
            attachmentFileText += extractedFileText;

            return reply(attachmentFileText, false);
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
