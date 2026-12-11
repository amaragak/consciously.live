import { permanentRedirect } from "next/navigation";

/** The new homepage now lives at `/`. */
export default function NewhomeRedirect() {
  permanentRedirect("/");
}
