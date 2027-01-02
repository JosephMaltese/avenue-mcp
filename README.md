# Avenue MCP

An MCP server for McMaster University's Avenue to Learn (Brightspace). It gives Claude Desktop tools to list courses, check grades, browse course content, and read announcements and attachments.

## Features

| Tool | Inputs | What it returns |
| --- | --- | --- |
| `list-all-courses` | None | Course names, codes, and IDs |
| `get-grades` | `courseId` | Grade names and displayed grades for a course |
| `get-course-content` | `courseId` | A course outline with modules, topics, and topic IDs |
| `read-course-topic` | `courseId`, `topicId` | Topic details and extracted text for supported files |
| `list-all-assignments` | `courseId` | Assignment names, IDs, due dates, instructions, and attachment names and IDs for a course |
| `read-assignment-attachments` | `courseId`, `assignmentId` | Assignment details and extracted text from supported attachments |
| `read-course-announcements` | `courseId` | Course announcements with their IDs, text, and attachment details |
| `read-announcement-attachment` | `courseId`, `announcementId`, `fileId` | Extracted text from a supported announcement attachment |

Claude can use the course IDs from the course list and the topic IDs from the outline to retrieve specific materials.
It can also use the assignment IDs from `list-all-assignments` to read assignment attachments for the same course.
To read an announcement attachment, Claude can get the announcement and file IDs from `read-course-announcements` and use them with the same course ID.

## Requirements

- Node.js and npm
- Claude Desktop with local MCP server support
- An Avenue to Learn account
- Playwright's Chromium browser

## Setup

Clone the repository and install the dependencies.

```bash
git clone https://github.com/JosephMaltese/avenue-mcp.git
cd avenue-mcp
npm install
npx playwright install chromium
```

Build the server and add it to Claude Desktop's configuration.

```bash
npm run setup
```

The setup script adds or updates the `avenue` entry in the existing `mcpServers` section. Other entries are preserved.

On Linux, setup also copies the current `DISPLAY` and `XAUTHORITY` values into the Avenue MCP entry when they are set. Run setup from the same graphical desktop session you use to launch Claude so headed Chromium can access that display.

1. Restart Claude Desktop.
2. Sign in to Avenue in the browser window that opens.
3. Once the server connects, ask Claude about your courses.

### Example requests

- “List my Avenue courses.”
- “Show me my grades for this course.”
- “Show me the modules and topics in this course.”
- “Read the lecture notes for this topic and summarize them.”
- “List the assignments and due dates for this course.”
- “Read the attachments for this assignment and summarize the instructions.”
- “Show me the announcements for this course.”
- “Read the attachment on the latest announcement and summarize it.”

## How it works

The server runs locally over MCP's standard input and output transport. Playwright opens a browser for the Avenue sign-in session. The tools request course information from Brightspace and format the results for Claude. For file topics and assignment attachments, the server downloads files and extracts text when the format is supported.

### Supported file formats

| Format | Support |
| --- | --- |
| PDF | Text extraction |
| Word (`.docx`) | Text extraction |
| PowerPoint (`.pptx`) | Slide text extraction |
| Plain text (`.txt`) | UTF-8 decoding |

Scanned PDFs and text inside images require OCR, which is not currently included. PowerPoint extraction reads slide text and does not include speaker notes.

## Development

Compile TypeScript after making changes.

```bash
npm run build
```

The setup script also runs the build. If the repository moves or the Node.js executable changes, run `npm run setup` again to update Claude's configuration.

| File | Purpose |
| --- | --- |
| `src/index.ts` | MCP server, tool registration, and course requests |
| `src/setup.ts` | Claude Desktop configuration setup |
| `src/extractors.ts` | Document text extraction |
| `src/formatters.ts` | Formatting for course data |
| `src/types.ts` | TypeScript types for course data |

## Troubleshooting

- **Server does not appear in Claude:** Run `npm run setup` again and restart Claude Desktop. Check the config path printed by the setup script.
- **Chromium is missing:** Run `npx playwright install chromium`.
- **Avenue sign-in is required:** Complete sign-in in the browser window opened by the server.
- **File text is unavailable:** Check whether the file format is supported and whether the document contains selectable text.
