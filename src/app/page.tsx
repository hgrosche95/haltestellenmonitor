import { Board } from "./Board";
import { EXTENDED_VIEW_TIMEOUT, REFRESH, SLEEP, UMBRELLA_THRESHOLD } from "@/config";
import { isMock } from "@/lib/mock";

export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ design?: string }> }) {
  const { design } = await searchParams;
  // Standard ist Entwurf B ("Widgets"); ?design=classic zeigt die alte LED-Ansicht
  const d = design === "classic" ? undefined : design === "a" || design === "c" ? design : "b";
  return <Board refresh={REFRESH} umbrellaThreshold={UMBRELLA_THRESHOLD} extendedTimeout={EXTENDED_VIEW_TIMEOUT} sleep={SLEEP} mock={isMock()} design={d} />;
}
