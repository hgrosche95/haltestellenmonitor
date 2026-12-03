import type { Metadata } from "next";
import { Kitchen } from "./Kitchen";
import "./kueche.css";

export const metadata: Metadata = { title: "Küche" };

/** Küchenleiste: /kueche */
export default function Page() {
  return <Kitchen />;
}
