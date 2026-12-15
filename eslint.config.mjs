import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next";
import firebaseRulesPlugin from "@firebase/eslint-plugin-security-rules";

export default defineConfig([
    ...next,
    firebaseRulesPlugin.configs["flat/recommended"],
    globalIgnores([".next/**", ".next-dev/**", "dist/**/*"]),
]);
