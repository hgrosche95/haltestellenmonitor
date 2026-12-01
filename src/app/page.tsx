import { Board } from "./Board";
import { REFRESH, UMBRELLA_THRESHOLD } from "@/config";
import { isMock } from "@/lib/mock";

export const dynamic = "force-dynamic";

export default function Page() {
  return <Board refresh={REFRESH} umbrellaThreshold={UMBRELLA_THRESHOLD} mock={isMock()} />;
}
