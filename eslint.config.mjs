import nextVitals from "eslint-config-next/core-web-vitals";

// Objet de la config Next qui déclare le plugin react-hooks.
const reactHooksPlugin = nextVitals.find((entry) => entry.plugins?.["react-hooks"])?.plugins[
  "react-hooks"
];

const config = [
  ...nextVitals,
  {
    plugins: { "react-hooks": reactHooksPlugin },
    // eslint-config-next 16.4 active les règles du React Compiler
    // (eslint-plugin-react-hooks 7.1) en erreur. Le code existant les
    // déclenche sans bug connu : elles restent visibles en avertissement,
    // à corriger fichier par fichier.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      "react-hooks/immutability": "warn",
    },
  },
];

export default config;
