import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const [owner, repository] = (process.env.GITHUB_REPOSITORY || "").split("/");
const base = repository && repository.toLowerCase() !== `${owner}.github.io`.toLowerCase()
  ? `/${repository}/`
  : "/";

export default defineConfig({
  base,
  plugins: [react()],
});
