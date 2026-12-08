import { notFound } from "next/navigation";
import PrintDemo from "./PrintDemo";

// Local-only fixture. No API, transaction, customer or inventory calls.
export default function PrintDemoPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <PrintDemo />;
}
