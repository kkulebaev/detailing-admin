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
import { configs as vizeConfigs } from 'oxlint-plugin-vize'

export default defineConfig({
  plugins: ['typescript', 'import', 'vue', 'vitest', 'unicorn'],
  jsPlugins: ['oxlint-plugin-vize'],
  categories: { correctness: 'error', suspicious: 'error' },
  // incremental: иначе мост молча отбрасывает vize-правила вне активного пресета,
  // а сверх happy-path здесь включены еще три.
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
    eqeqeq: ['error', 'always', { null: 'ignore' }],
    'no-console': 'error',
    'no-param-reassign': 'error',
    'typescript/no-explicit-any': 'error',
    'unicorn/prefer-number-properties': 'error',
    'unicorn/explicit-length-check': 'error',
    // Сортировка на месте в computed молча мутирует реактивный источник.
    'unicorn/no-array-sort': 'error',
    'unicorn/no-useless-spread': 'error',
    'unicorn/prefer-set-has': 'error',
    // Плагин unicorn подключен ради правил выше; его правила из категорий по умолчанию
    // здесь не нужны: фабрики во вложенных функциях и thenable-фейки в тестах намеренные,
    // а postMessage в sw.js — это Client.postMessage без targetOrigin.
    'unicorn/consistent-function-scoping': 'off',
    'unicorn/no-thenable': 'off',
    'unicorn/no-array-reverse': 'off',
    'unicorn/require-post-message-target-origin': 'off',
    // Одноименная переменная во вложенном скоупе здесь почти всегда намеренная: `row`
    // из транзакции наружу, параметры `it.each`, `resolve` у thenable-фейков.
    'no-shadow': 'off',
    // `_setClientForTest` и подобные — принятая метка тестовых хуков в модулях.
    'no-underscore-dangle': 'off',
    // Импорты ради побочного эффекта (CSS, instrument.js для Sentry) нужны намеренно.
    'import/no-unassigned-import': 'off',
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
        'vue/define-props-declaration': 'error',
        'vue/define-emits-declaration': 'error',
        ...vizeConfigs.happyPath,
        // SPA без SSR: браузерные глобалы в setup допустимы.
        'vize/ssr/no-browser-globals-in-ssr': 'off',
        // `props.x` явно показывает реактивный источник, а деструктурированный проп,
        // переданный в composable или watch без геттера, молча теряет реактивность.
        'vize/script/define-props-destructuring': 'off',
        // Сверх happy-path: замены eslint-правил, которые были в старом конфиге.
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
        // `vi.fn()` типизируется через `vi.mocked`/модуль, который мокается; параметры на
        // каждом вызове дублировали бы сигнатуру мокаемой функции.
        'vitest/require-mock-type-parameters': 'off',
        // Тесты проверяют сам факт отказа, а не текст ошибки (часто это сообщение Zod).
        'vitest/require-to-throw-message': 'off',
      },
    },
  ],
})
