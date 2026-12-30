import os from "node:os";
import path from "node:path";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";

const platform: NodeJS.Platform = os.platform();
let claudeConfigFilePath: string = '';
const currentDir: string = import.meta.dirname;
const serverPath = path.join(currentDir, "../build/index.js");

async function addServerToClaudeConfig(
    configPath: string,
    serverPath: string,
    env?: Record<string, string>
) {
    console.log("Claude config path:", configPath);
    let config;

    try {
        config = JSON.parse(await readFile(configPath, "utf-8"));
    } catch (err) {
        // Ignore every error except file not found
        if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
            throw err;
        }
        config = {};
    }

    config.mcpServers ??= {};

    config.mcpServers.avenue = {
        "command": process.execPath,
        "args": [serverPath],
        ...(env ? { env } : {})
    }

    await mkdir(dirname(configPath), { recursive: true });
    await writeFile(configPath, JSON.stringify(config, null, 2));
    console.log("Setup has completed successfully! Restart your Claude app to begin using the avenue mcp tool.")
}

switch (platform) {
    case "darwin":
        console.log("Setting up avenue-mcp for MacOS platform...");
        claudeConfigFilePath = path.join(
            os.homedir(),
            "Library",
            "Application Support",
            "Claude",
            "claude_desktop_config.json"
        );
        break;
    case "win32":
        console.log("Setting up avenue-mcp for Windows platform...");
        if (!process.env.APPDATA) {
            throw new Error("APPDATA is missing");
        }

        claudeConfigFilePath = path.join(
            process.env.APPDATA,
            "Claude",
            "claude_desktop_config.json"
        );
        break;
    case "linux":
        console.log("Setting up avenue-mcp for Linux platform...");
        claudeConfigFilePath = path.join(
            process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"),
            "Claude",
            "claude_desktop_config.json"
        );
        const displayEnv = Object.fromEntries(
            (["DISPLAY", "XAUTHORITY"] as const)
                .flatMap((name) => process.env[name] ? [[name, process.env[name] as string]] : [])
        );
        await addServerToClaudeConfig(claudeConfigFilePath, serverPath, displayEnv);
        break;
    default:
        console.log(`Unsupported OS: ${platform}`);
        process.exit(0);
}

if (platform !== "linux") {
    await addServerToClaudeConfig(claudeConfigFilePath, serverPath);
}
