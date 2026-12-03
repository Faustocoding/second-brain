import App from "@/components/App";
import { aiEnabled } from "@/lib/ai";

export default function Page() {
  return <App ai={aiEnabled()} />;
}
