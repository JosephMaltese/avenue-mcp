export interface CourseListResponse {
    PagingInfo?: any;
    Items?: CourseWrapper[];
}

export interface CourseWrapper {
    OrgUnit: Course
}

export interface Course {
    Id?: string;
    Name?: string;
    Code?: string;
}

export interface Grade {
    GradeObjectName?: string;
    DisplayedGrade?: string;
}

export interface CourseContentResponse {
    Modules: CourseModule[]
}

export interface CourseModule {
    ModuleId: number;
    Title: string;
    Modules: CourseModule[];
    Topics: CourseTopic[];
    LastModifiedDate: string;
}

export interface CourseTopic {
    ActivityId: string;
    LastModifiedDate: string;
    TopicId: number;
    Identifier: string;
    TypeIdentifier: string;
    Title: string;
    Url: string;
}

export interface TopicDetails {
    Description: { Text: string };
    Url: string;
    Title: string;
    ShortTitle: string;
    LastModifiedDate: string;
    TopicType: number;
    Type: number;
}

export interface Assignment {
    Id?: number;
    Name?: string;
    DueDate?: string;
    CustomInstructions?: {
        Text?: string;
    };
    Attachments: AssignmentAttachment[];
}

export interface AssignmentAttachment {
    FileId?: number;
    FileName?: string;
}

export interface AssignmentAttachment {
    FileId?: number;
    FileName?: string;
}

export interface CourseAnnouncement {
    Id?: number;
    Attachments: AssignmentAttachment[];
    CreatedDate?: string;
    LastModifiedDate?: string;
    Title?: string;
    Body: {
        Text?: string;
    }
}