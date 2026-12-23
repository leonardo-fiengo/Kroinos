import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

export default defineConfig([
  ...nextVitals,
  // Keep the new React compiler diagnostics visible while migrating the
  // existing, non-compiled editor's draft restoration/history in a later pass.
  {
    files: ["components/Navbar.jsx", "components/admin/AdminAnalytics.jsx", "components/admin/CanvasArticleEditor.jsx"],
    rules: { "react-hooks/set-state-in-effect": "warn", "react-hooks/refs": "warn" },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
]);
