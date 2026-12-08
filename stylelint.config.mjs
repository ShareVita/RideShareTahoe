/** @type {import("stylelint").Config} */
const stylelintConfig = {
  extends: ['stylelint-config-standard', 'stylelint-config-tailwindcss'],
  rules: {
    // Tailwind's @apply takes utility class names, not the CSS Mixins syntax stylelint checks.
    'at-rule-prelude-no-invalid': [true, { ignoreAtRules: ['apply'] }],
    'color-hex-length': 'short',
    'declaration-block-no-duplicate-properties': true,
    'declaration-block-no-redundant-longhand-properties': true,
    'no-duplicate-selectors': true,
  },
};

export default stylelintConfig;
