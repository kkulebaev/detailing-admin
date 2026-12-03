// Единственное правило, которое здесь реально окупается, —
// `typescript/consistent-type-assertions` с `assertionStyle: 'never'`:
// запрещает `x as T` и `<T>x`. `as const` — это const assertion (другой узел AST)
// и остается разрешенным; это важно, потому что роуты API закрепляют литеральные
// типы успеха через `ok: true as const`.
//
// Сам oxlint видит в .vue только <script>, поэтому правила для шаблонов (аналог
// eslint-plugin-vue flat/essential) идут через oxlint-plugin-vize. Их ошибки указывают на
// начало файла, а настоящая позиция — в хвосте сообщения: `(at <template>:9:21)`.
// Обертка `oxlint-vize`, которая это чинит, не справляется с этим конфигом (падает на
// сверке списка файлов), поэтому запускается голый `oxlint`.
//
// Намеренно игнорируются:
//   - `apps/web/src/components/ui/**` — вендоренный shadcn-vue, сторонние паттерны
//   - `apps/api/scripts/**` — CLI-скрипты сидов читают JSON-файлы в схемы
import { defineConfig } from 'oxlint'

export default defineConfig({
  plugins: ['typescript', 'import', 'vue', 'vitest'],
  jsPlugins: ['oxlint-plugin-vize'],
  categories: { correctness: 'off' },
  settings: { vize: { preset: 'incremental' } },
  ignorePatterns: [
    '**/dist/**',
    '**/drizzle/**',
    '**/.tmp/**',
    'apps/web/src/components/ui/**',
    'apps/web/src/lib/generated/**',
    'apps/api/scripts/**',
    '**/*.config.{ts,js,cjs,mjs}',
    '**/vite-env.d.ts',
  ],
  rules: {
    'typescript/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
    'import/first': 'error',
  },
  overrides: [
    {
      files: ['**/*.vue'],
      rules: {
        'vue/no-arrow-functions-in-watch': 'error',
        'vue/no-async-in-computed-properties': 'error',
        'vue/no-computed-properties-in-data': 'error',
        'vue/no-deprecated-data-object-declaration': 'error',
        'vue/no-deprecated-delete-set': 'error',
        'vue/no-deprecated-destroyed-lifecycle': 'error',
        'vue/no-deprecated-events-api': 'error',
        'vue/no-deprecated-model-definition': 'error',
        'vue/no-deprecated-props-default-this': 'error',
        'vue/no-deprecated-vue-config-keycodes': 'error',
        'vue/no-dupe-keys': 'error',
        'vue/no-export-in-script-setup': 'error',
        'vue/no-expose-after-await': 'error',
        'vue/no-lifecycle-after-await': 'error',
        'vue/no-reserved-component-names': 'error',
        'vue/no-reserved-keys': 'error',
        'vue/no-reserved-props': 'error',
        'vue/no-shared-component-data': 'error',
        'vue/no-side-effects-in-computed-properties': 'error',
        'vue/no-watch-after-await': 'error',
        'vue/prefer-import-from-vue': 'error',
        'vue/require-prop-type-constructor': 'error',
        'vue/require-render-return': 'error',
        'vue/require-slots-as-functions': 'error',
        'vue/return-in-computed-property': 'error',
        'vue/return-in-emits-validator': 'error',
        'vue/valid-define-emits': 'error',
        'vue/valid-define-options': 'error',
        'vue/valid-define-props': 'error',
        'vue/valid-next-tick': 'error',
        'vize/vue/multi-word-component-names': 'error',
        'vize/vue/no-child-content': 'error',
        'vize/script/no-deprecated-dollar-listeners-api': 'error',
        'vize/script/no-deprecated-dollar-scopedslots-api': 'error',
        'vize/vue/no-deprecated-filter': 'error',
        'vize/vue/no-deprecated-functional-template': 'error',
        'vize/vue/no-deprecated-html-element-is': 'error',
        'vize/vue/no-deprecated-inline-template': 'error',
        'vize/vue/no-deprecated-router-link-tag-prop': 'error',
        'vize/vue/no-deprecated-scope-attribute': 'error',
        'vize/vue/no-deprecated-slot-attribute': 'error',
        'vize/vue/no-deprecated-slot-scope-attribute': 'error',
        'vize/vue/no-deprecated-v-bind-sync': 'error',
        'vize/vue/no-deprecated-v-is': 'error',
        'vize/vue/no-deprecated-v-on-native-modifier': 'error',
        'vize/vue/no-deprecated-v-on-number-modifiers': 'error',
        'vize/vue/no-dupe-v-else-if': 'error',
        'vize/vue/no-duplicate-attributes': 'error',
        'vize/vue/no-mutating-props': 'error',
        'vize/script/no-ref-as-operand': 'error',
        'vize/vue/no-template-key': 'error',
        'vize/vue/no-textarea-mustache': 'error',
        'vize/vue/no-unused-components': 'error',
        'vize/vue/no-unused-vars': 'error',
        'vize/script/no-use-computed-property-like-method': 'error',
        'vize/vue/no-use-v-if-with-v-for': 'error',
        'vize/vue/no-useless-template-attributes': 'error',
        'vize/vue/no-v-for-template-key-on-child': 'error',
        'vize/vue/no-v-text-v-html-on-component': 'error',
        'vize/vue/require-component-is': 'error',
        'vize/vue/require-toggle-inside-transition': 'error',
        'vize/vue/require-v-for-key': 'error',
        'vize/script/require-valid-default-prop': 'error',
        'vize/vue/use-v-on-exact': 'error',
        'vize/vue/valid-attribute-name': 'error',
        'vize/vue/valid-template-root': 'error',
        'vize/vue/valid-v-bind': 'error',
        'vize/vue/valid-v-cloak': 'error',
        'vize/vue/valid-v-else-if': 'error',
        'vize/vue/valid-v-else': 'error',
        'vize/vue/valid-v-for': 'error',
        'vize/vue/valid-v-html': 'error',
        'vize/vue/valid-v-if': 'error',
        'vize/vue/valid-v-is': 'error',
        'vize/vue/valid-v-memo': 'error',
        'vize/vue/valid-v-model': 'error',
        'vize/vue/valid-v-on': 'error',
        'vize/vue/valid-v-once': 'error',
        'vize/vue/valid-v-pre': 'error',
        'vize/vue/valid-v-show': 'error',
        'vize/vue/valid-v-slot': 'error',
        'vize/vue/valid-v-text': 'error',
        'vize/vue/html-button-has-type': 'error',
        'vize/vue/require-component-registration': 'error',
        'vize/vue/no-undefined-refs': 'error',
      },
    },
    {
      files: ['**/e2e/**/*.ts'],
      rules: { 'typescript/consistent-type-assertions': 'off' },
    },
    {
      files: ['**/test/**/*.{ts,vue}'],
      rules: {
        // Приведения типов в моках — часть инструментария тестов.
        'typescript/consistent-type-assertions': 'off',
        // `vi.mock` по соглашению стоит перед импортами, на которые влияет; vitest его поднимает.
        'import/first': 'off',
        // Без CI забытый `it.skip` так и остался бы выключенным, и никто бы не заметил.
        'vitest/no-disabled-tests': 'error',
      },
    },
  ],
})
