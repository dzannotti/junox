import "@fontsource/montserrat/latin-600.css";
import "@fontsource/orbitron/latin-600.css";
import "@fontsource/righteous/latin-400.css";
import "./ui/style.css";
import { initAudio } from "./audio.ts";
import patches from "./junox/patches.ts";
import { find, runApp, say } from "./ui/app.ts";
import { decodePatch, SHARED } from "./ui/share.ts";

const patch = decodePatch(location.hash.replace(SHARED, "")) ?? patches[0];
const volume = find("#volume", HTMLInputElement).valueAsNumber;
const audio = await initAudio(patch, volume).catch((error: unknown) => {
  say("This browser cannot run the sound engine");
  console.error(error);
});
if (audio) runApp(audio, patch);
