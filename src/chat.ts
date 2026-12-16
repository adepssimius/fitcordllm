/**
 * Headless chat REPL — the same bot, driven from stdin. See the README.
 *
 *   DATA_DIR="$PWD/.local" GIT_REMOTE_URL=/path/to/bare.git pnpm chat
 */
import { chat } from "discordllm";
import bot from "./bot.js";

chat(bot);
