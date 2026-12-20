import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypeScript from "eslint-config-next/typescript";

export default [
  ...nextVitals,
  ...nextTypeScript,
  // Surface new compiler diagnostics while migrating pre-existing hooks.
  { rules: {
    // Static export intentionally uses images: { unoptimized: true } for pixel art sprites and blob media.
    "@next/next/no-img-element": "off",
    "react-hooks/refs": "warn",
    "react-hooks/purity": "warn",
    "react-hooks/set-state-in-effect": "warn",
  } },
  { ignores: [".next/**", ".next-dev/**", "out/**", "test-results/**"] },
];
