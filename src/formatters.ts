import {Assignment, Course, CourseAnnouncement, CourseModule, CourseTopic, TopicDetails} from "./types.js";

export function formatCourse(course: Course): string {
    return [
        `Id: ${course.Id || "Unknown"}`,
        `Name: ${course.Name || "Unknown"}`,
        `Code: ${course.Code || "Unknown"}`
    ].join("\n");
}

export function formatCourseModule(module: CourseModule, level = 0): string {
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

export function formatCourseTopic(topic: CourseTopic, level: number): string {
    const indent = "  ".repeat(level);

    return [
        `${indent}- ${topic.Title || "Untitled topic"} (topic ID: ${topic.TopicId})`,
        `${indent}  Type: ${topic.TypeIdentifier || "Unknown"}`,
        `${indent}  URL: ${topic.Url || "Unknown"}`,
        `${indent}  Last modified: ${topic.LastModifiedDate || "Unknown"}`,
    ].join("\n");
}

export function formatTopicDetails(topicDetails: TopicDetails) {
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

export function formatAssignment(assignment: Assignment) {
    return [
        `Id: ${assignment.Id || "Unknown"}`,
        `Name: ${assignment.Name || "Unknown"}`,
        `Due Date: ${assignment.DueDate || "Unknown"}`,
        `Instructions: ${assignment.CustomInstructions?.Text || "Unknown"}`,
        `Attachments:`,
        ...assignment.Attachments.map((a) => `  Id: ${a.FileId || "Unknown"}, Name: ${a.FileName || "Unknown"}`),
    ].join("\n");
}

export function formatCourseAnnouncement(announcement: CourseAnnouncement) {
    return [
        `Announcement Id: ${announcement.Id || "Unknown"}`,
        `Attachments:`,
        ...announcement.Attachments.map((a) => `  Id: ${a.FileId || "Unknown"}, Name: ${a.FileName || "Unknown"}`),
        `Created Date: ${announcement.CreatedDate || "Unknown"}`,
        `Last Modified Date: ${announcement.LastModifiedDate || "Unknown"}`,
        `Title: ${announcement.Title || "Unknown"}`,
        `Body: ${announcement.Body.Text || "Unknown"}`
    ].join("\n");
}
