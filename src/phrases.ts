import type { Phrasebook } from "discordllm";
import { FITCORD_SERVER } from "./prompts.js";
import { LIFTOSAUR_SERVER, SUUNTO_SERVER } from "./suunto/mcp.js";

/** The live progress message, in the words a person would use. */
export const phrasebook: Phrasebook = {
  rootLabel: "the repository",
  services: { [SUUNTO_SERVER]: "Suunto", [LIFTOSAUR_SERVER]: "Liftosaur" },
  phrases: {
    [SUUNTO_SERVER]: {
      wellness_sleep: "Pulling last night's sleep from Suunto",
      wellness_sleepstages: "Pulling sleep stages from Suunto",
      wellness_recovery: "Pulling recovery data from Suunto",
      wellness_activity: "Pulling daily activity from Suunto",
      workouts_list: "Looking up workouts on Suunto",
      workouts_get: "Opening a workout on Suunto",
      workouts_sml: "Reading a workout's detailed samples",
      workouts_fit: "Downloading a workout file",
      workouts_stats: "Pulling workout statistics from Suunto",
      guides_list: "Checking the guides on the watch",
      guides_upload: "Loading a guide onto the watch",
      guides_update: "Updating a guide on the watch",
      guides_delete: "Removing a guide from the watch",
      guides_download: "Downloading a guide from the watch",
    },
    [LIFTOSAUR_SERVER]: {
      get_program: "Reading the Liftosaur program",
      update_program: "Updating the Liftosaur program",
      get_history: "Looking up lifting history",
      get_liftoscript_reference: "Checking the Liftoscript reference",
    },
    [FITCORD_SERVER]: {
      workspace_status: "Checking what this thread has changed",
      sync: "Bringing in the latest from the base branch",
      ship: "Shipping this thread's changes",
      workspace_reset: "Discarding this thread's changes",
    },
  },
};
