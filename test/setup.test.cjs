const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { parse } = require('jsonc-parser');
const { defaults } = require('../dist/config');
const { generateEntry, restoreSource } = require('../dist/engine');
const {
  setupProject,
  createInitialCommit,
  gitStatus,
  editorDefaults,
  editorConfiguration,
  readEditorSettings,
  mergeRecoveries,
  findWindhawk
} = require('../dist/setup');
const { readWindhawkPaths } = require('../dist/windhawk');
const { nodeFiles, commitRestore } = require('../dist/io');

test('new Git setup and ignore rules are idempotent and preserve an enclosing repository', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wham-git-setup-'));
  await fs.mkdir(root, { recursive: true });
  const git = process.env.WHAM_TEST_GIT || 'git';
  try {
    await fs.writeFile(path.join(root, '.gitignore'), '# keep this\nprivate/\n');
    assert.equal((await setupProject(root, { git })).gitInitialized, true);
    assert.equal((await setupProject(root, { git })).gitInitialized, false);
    assert.ok((await fs.stat(path.join(root, '.git'))).isDirectory());
    const ignore = await fs.readFile(path.join(root, '.gitignore'), 'utf8');
    assert.ok(ignore.startsWith('# keep this\nprivate/\n'));
    assert.equal(ignore.split('/output/').length - 1, 1);
    const status = await gitStatus(root, git);
    assert.ok(status.branch);
    assert.ok(status.changes > 0);
    const child = path.join(root, 'nested');
    await fs.mkdir(child);
    assert.equal((await setupProject(child, { git })).gitInitialized, false);
    await assert.rejects(fs.stat(path.join(child, '.git')), /ENOENT/);
    // Git reports the canonical path, which differs when TEMP uses 8.3 short names (as on CI runners).
    const canonicalRoot = await fs.realpath(root);
    assert.equal(
      (await gitStatus(child, git)).root.toLowerCase(),
      canonicalRoot.split(path.sep).join('/').toLowerCase()
    );
    execFileSync(git, ['-C', root, 'check-ignore', 'output/anything.wh.cpp']);
    for (const file of ['.vscode/settings.json', '.vscode/c_cpp_properties.json', '.clangd'])
      execFileSync(git, ['-C', root, 'check-ignore', file]);
    for (const file of ['windhawk-amalgamation.json', '.clang-format', '.vscode/extensions.json'])
      assert.throws(() => execFileSync(git, ['-C', root, 'check-ignore', file], { stdio: 'pipe' }));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('editor configuration resolves Windhawk APIs and preserves existing JSONC and formatting options', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wham-editor-setup-'));
  const installation = path.join(root, 'windhawk');
  await fs.mkdir(path.join(root, '.vscode'), { recursive: true });
  await fs.mkdir(path.join(installation, 'Compiler/bin'), { recursive: true });
  await fs.mkdir(path.join(installation, 'Compiler/include'), { recursive: true });
  for (const file of ['Compiler/bin/clang++.exe', 'Compiler/bin/clangd.exe', 'Compiler/include/windhawk_api.h'])
    await fs.writeFile(path.join(installation, file), 'fixture');
  try {
    await fs.writeFile(
      path.join(root, '.vscode/settings.json'),
      '// keep comment\n{ "files.autoSave": "off", "[cpp]": {"editor.wordWrap": "on"}, }\n'
    );
    await fs.writeFile(
      path.join(root, '.vscode/c_cpp_properties.json'),
      '{"configurations":[{"name":"Other","defines":["USER"]}],"version":4}'
    );
    await fs.writeFile(path.join(root, '.clang-format'), 'BasedOnStyle: Microsoft\nColumnLimit: 120\nIndentWidth: 4\n');
    await fs.writeFile(path.join(root, '.clangd'), 'Diagnostics:\n  UnusedIncludes: None\n');
    const project = { root, config: { ...defaults } },
      editor = { installationPath: installation, integration: 'both', indentStyle: 'tabs', indentSize: 3 };
    const files = await editorConfiguration(project, editor);
    const settings = files.get('.vscode/settings.json').toString();
    assert.ok(settings.includes('// keep comment'));
    const parsed = parse(settings);
    assert.equal(parsed['files.autoSave'], 'off');
    assert.equal(parsed['[cpp]']['editor.wordWrap'], 'on');
    assert.equal(parsed['[cpp]']['editor.tabSize'], 3);
    assert.equal(parsed['[cpp]']['editor.insertSpaces'], false);
    const properties = parse(files.get('.vscode/c_cpp_properties.json').toString());
    assert.equal(properties.configurations[0].name, 'Other');
    const config = properties.configurations.find(item => item.name === 'Windhawk (WHAM)');
    assert.ok(config.defines.includes('WH_MOD'));
    assert.ok(config.defines.includes('WH_EDITING'));
    assert.ok(config.forcedInclude[0].endsWith('windhawk_api.h'));
    assert.deepEqual(config.compilerArgs, ['-target', 'x86_64-w64-mingw32']);
    const format = files.get('.clang-format').toString();
    assert.ok(format.includes('ColumnLimit: 120'));
    assert.ok(format.includes('UseTab: Always'));
    assert.ok(format.includes('IndentWidth: 3'));
    const clangd = files.get('.clangd').toString();
    assert.ok(clangd.startsWith('Diagnostics:\n  UnusedIncludes: None'));
    assert.ok(clangd.includes('-DWH_MOD'));
    for (const [file, bytes] of files) {
      await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await fs.writeFile(path.join(root, file), bytes);
    }
    const repeated = await editorConfiguration(project, editor);
    for (const [file, bytes] of repeated) assert.deepEqual(bytes, files.get(file), file);
    const applied = await readEditorSettings(root);
    assert.equal(applied.installationPath, installation);
    assert.equal(applied.indentSize, 3);
    assert.equal(applied.indentStyle, 'tabs');
    assert.equal(applied.integration, 'both');
    await fs.writeFile(
      path.join(root, '.vscode/settings.json'),
      '{"[cpp]":{"editor.tabSize":8,"editor.insertSpaces":true}}'
    );
    const sharedFormat = await readEditorSettings(root);
    assert.equal(sharedFormat.indentSize, 3);
    assert.equal(
      sharedFormat.indentStyle,
      'tabs',
      'Shared formatting takes precedence over a stale local editor mirror'
    );
    await fs.rm(path.join(root, '.vscode/settings.json'));
    await fs.rm(path.join(root, '.vscode/c_cpp_properties.json'));
    const formattingOnly = await readEditorSettings(root);
    assert.equal(formattingOnly.indentSize, 3);
    assert.equal(formattingOnly.indentStyle, 'tabs');
    assert.equal(formattingOnly.installationPath, '');
    assert.equal(formattingOnly.integration, undefined);
    await fs.writeFile(path.join(root, '.vscode/settings.json'), '{broken');
    await fs.writeFile(path.join(root, '.clang-format'), 'IndentWidth: [broken');
    assert.deepEqual(await readEditorSettings(root), { ...editorDefaults, integration: undefined });
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('editor configuration handles blank, null and multi-document existing files', async () => {
  const { parseAllDocuments } = require('yaml');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wham-editor-edge-'));
  const project = { root, config: { ...defaults } },
    editor = { installationPath: '', integration: 'cpp', indentStyle: 'tabs', indentSize: 3 };
  const configure = async files => {
    await fs.rm(path.join(root, '.vscode'), { recursive: true, force: true });
    await fs.rm(path.join(root, '.clang-format'), { force: true });
    for (const [file, text] of Object.entries(files)) {
      await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await fs.writeFile(path.join(root, file), text);
    }
    return editorConfiguration(project, editor);
  };
  const sections = files => parseAllDocuments(files.get('.clang-format').toString()).map(document => document.toJS());
  try {
    // Blank files are treated like missing ones instead of crashing on parse results.
    let files = await configure({ '.vscode/settings.json': '  \n', '.clang-format': '' });
    assert.equal(parse(files.get('.vscode/settings.json').toString())['[cpp]']['editor.tabSize'], 3);
    assert.deepEqual(
      sections(files).map(section => [section.BasedOnStyle, section.IndentWidth, section.UseTab]),
      [['Chromium', 3, 'Always']]
    );
    await assert.rejects(configure({ '.vscode/settings.json': 'null' }), /settings\.json must be a JSON object/);
    // Every document keeps one separator; only C++ sections receive WHAM indentation.
    for (const format of [
      '---\nLanguage: Cpp\nColumnLimit: 90\n---\nLanguage: JavaScript\nIndentWidth: 2\n',
      'Language: Cpp\nColumnLimit: 90\n---\nLanguage: JavaScript\nIndentWidth: 2\n'
    ]) {
      files = await configure({ '.clang-format': format });
      const text = files.get('.clang-format').toString();
      assert.doesNotMatch(text, /---\n---/);
      assert.deepEqual(
        sections(files).map(section => [section.Language, section.ColumnLimit, section.IndentWidth]),
        [
          ['Cpp', 90, 3],
          ['JavaScript', undefined, 2]
        ]
      );
    }
    // A file with only other languages gains a C++ section.
    files = await configure({ '.clang-format': 'Language: JavaScript\nIndentWidth: 2\n' });
    assert.deepEqual(
      sections(files).map(section => [section.Language, section.IndentWidth]),
      [
        ['JavaScript', 2],
        ['Cpp', 3]
      ]
    );
    await fs.writeFile(path.join(root, '.clang-format'), files.get('.clang-format'));
    assert.equal(
      (await readEditorSettings(root)).indentSize,
      3,
      'Reading settings uses the C++ section, not the first one'
    );
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('recover multiple mods, deduplicate shared files, retain entries and detect divergent copies', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wham-multi-restore-'));
  await fs.mkdir(path.join(root, 'src'), { recursive: true });
  try {
    await fs.writeFile(path.join(root, 'src/a.cpp'), '#include "shared.h"\nint a;\n');
    await fs.writeFile(path.join(root, 'src/b.cpp'), '#include "shared.h"\nint b;\n');
    await fs.writeFile(path.join(root, 'src/shared.h'), '#pragma once\nint shared = 1;\n');
    const project = { root, config: { ...defaults } };
    const a = await generateEntry(project, path.join(root, 'src/a.cpp'), nodeFiles),
      b = await generateEntry(project, path.join(root, 'src/b.cpp'), nodeFiles);
    const combined = mergeRecoveries([restoreSource(a.bytes), restoreSource(b.bytes)]);
    assert.equal(combined.files.size, 3);
    assert.equal(combined.conflicts.length, 0);
    assert.deepEqual(combined.manifest.config.entries, ['a.cpp', 'b.cpp']);
    await commitRestore(combined, path.join(root, 'recovered'));
    const edited = restoreSource(Buffer.from(b.bytes.toString().replace('shared = 1', 'shared = 2')));
    const conflict = mergeRecoveries([restoreSource(a.bytes), edited]);
    assert.deepEqual(conflict.conflicts, ['src/shared.h']);
    await assert.rejects(commitRestore(conflict, path.join(root, 'blocked')), /Unresolved/);
    await assert.rejects(fs.stat(path.join(root, 'blocked')), /ENOENT/);
    assert.ok(!JSON.stringify(combined.manifest.config).includes(root));
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('initial commit contains only setup and recovered sources, and protects existing repositories/staging', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wham-initial-commit-')),
    git = process.env.WHAM_TEST_GIT || 'git';
  await fs.mkdir(root, { recursive: true });
  const gitRun = (...args) => execFileSync(git, ['-C', root, ...args], { encoding: 'utf8', stdio: 'pipe' });
  try {
    const project = await setupProject(root, { git });
    assert.equal(project.gitInitialized, true);
    gitRun('config', 'user.name', 'WHAM Test');
    gitRun('config', 'user.email', 'wham-test@example.invalid');
    gitRun('config', 'commit.gpgsign', 'false');
    gitRun('config', 'core.hooksPath', path.join(root, 'empty-hooks'));
    const editor = await editorConfiguration(project, {
      installationPath: '',
      integration: 'cpp',
      indentStyle: 'spaces',
      indentSize: 2
    });
    for (const [file, bytes] of editor) {
      await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await fs.writeFile(path.join(root, file), bytes);
    }
    await fs.writeFile(path.join(root, 'src/recovered.cpp'), 'int recovered;');
    await fs.writeFile(path.join(root, 'src/shared [1].h'), 'int shared;');
    await fs.writeFile(path.join(root, 'unrelated.txt'), 'leave me alone');
    await fs.writeFile(path.join(root, 'output/recovered.wh.cpp'), 'generated');
    gitRun('add', 'unrelated.txt');
    await assert.rejects(createInitialCommit(project, ['src/recovered.cpp'], git), /staged changes/);
    assert.equal(gitRun('diff', '--cached', '--name-only').trim(), 'unrelated.txt');
    gitRun('rm', '--cached', 'unrelated.txt');
    await createInitialCommit(project, ['src/recovered.cpp', 'src/shared [1].h'], git);
    assert.deepEqual(gitRun('ls-tree', '-r', '--name-only', 'HEAD').trim().split(/\r?\n/), [
      '.clang-format',
      '.gitignore',
      '.vscode/extensions.json',
      'src/recovered.cpp',
      'src/shared [1].h',
      'windhawk-amalgamation.json'
    ]);
    assert.equal(gitRun('diff', '--cached', '--name-only').trim(), '');
    assert.equal(gitRun('log', '-1', '--format=%s').trim(), 'Initialize WHAM project');
    assert.equal(gitRun('status', '--porcelain').trim(), '?? unrelated.txt');
    const head = gitRun('rev-parse', 'HEAD');
    await assert.rejects(createInitialCommit(project, [], git), /already has a commit/);
    assert.equal(gitRun('rev-parse', 'HEAD'), head);
    await fs.mkdir(path.join(root, 'nested'));
    const nested = await setupProject(path.join(root, 'nested'), { git });
    assert.equal(nested.gitInitialized, false);
    await assert.rejects(createInitialCommit(nested, [], git), /new project repository/);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('initial commit reports missing identity without changing Git identity or removing setup', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wham-commit-identity-')),
    git = process.env.WHAM_TEST_GIT || 'git';
  await fs.mkdir(root, { recursive: true });
  try {
    const project = await setupProject(root, { git });
    for (const key of ['user.name', 'user.email'])
      execFileSync(git, ['-C', root, 'config', key, ''], { stdio: 'pipe' });
    await assert.rejects(createInitialCommit(project, [], git));
    for (const key of ['user.name', 'user.email'])
      assert.equal(execFileSync(git, ['-C', root, 'config', '--get', key], { encoding: 'utf8' }).trim(), '');
    assert.ok((await fs.stat(path.join(root, 'windhawk-amalgamation.json'))).isFile());
    assert.ok((await gitStatus(root, git)).changes > 0);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('editor setup always recommends both services and preserves recommendations and JSONC comments', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wham-editor-recommendations-'));
  const installation = path.join(root, 'windhawk');
  try {
    for (const file of ['Compiler/bin/clang++.exe', 'Compiler/bin/clangd.exe', 'Compiler/include/windhawk_api.h']) {
      const target = path.join(installation, file);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, 'fixture');
    }
    await fs.mkdir(path.join(root, '.vscode'));
    const project = { root, config: { ...defaults } };
    const file = '.vscode/extensions.json';
    const cpp = 'ms-vscode.cpptools',
      clangd = 'llvm-vs-code-extensions.vscode-clangd';
    for (const integration of ['cpp', 'clangd', 'both', undefined]) {
      const first = integration === 'clangd' ? clangd : cpp;
      await fs.writeFile(
        path.join(root, file),
        `// Project extensions\n{\n  "recommendations": [\n    "example.custom", // Keep custom\n    "${first}", // Keep this comment too\n  ],\n  "unwantedRecommendations": ["example.unwanted"]\n}\n`
      );
      const settings = integration
        ? { ...editorDefaults, integration, installationPath: installation }
        : editorDefaults;
      const updated = (await editorConfiguration(project, settings)).get(file).toString();
      const errors = [];
      assert.deepEqual(parse(updated, errors, { allowTrailingComma: true }), {
        recommendations: ['example.custom', first, first === cpp ? clangd : cpp],
        unwantedRecommendations: ['example.unwanted']
      });
      assert.deepEqual(errors, []);
      for (const comment of ['// Project extensions', '// Keep custom', '// Keep this comment too'])
        assert.ok(updated.includes(comment), comment);
      await fs.writeFile(path.join(root, file), updated);
      assert.equal((await editorConfiguration(project, settings)).get(file).toString(), updated);
    }
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('editor service transitions activate only the selected services and preserve custom clangd settings', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wham-service-transition-'));
  const installation = path.join(root, 'windhawk');
  try {
    for (const file of ['Compiler/bin/clang++.exe', 'Compiler/bin/clangd.exe', 'Compiler/include/windhawk_api.h']) {
      const target = path.join(installation, file);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, 'fixture');
    }
    await fs.mkdir(path.join(root, '.vscode'));
    await fs.writeFile(
      path.join(root, '.vscode/settings.json'),
      JSON.stringify({ 'clangd.arguments': ['--log=verbose'], 'clangd.enable': false })
    );
    const project = { root, config: { ...defaults } };
    for (const integration of ['clangd', 'cpp', 'both', 'cpp', 'clangd', 'both']) {
      const files = await editorConfiguration(project, {
        installationPath: installation,
        integration,
        indentStyle: 'spaces',
        indentSize: 4
      });
      for (const [file, bytes] of files) {
        const target = path.join(root, file);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, bytes);
      }
      const settings = JSON.parse(files.get('.vscode/settings.json'));
      assert.equal(settings['clangd.enable'], integration !== 'cpp');
      assert.equal(settings['C_Cpp.intelliSenseEngine'], integration === 'clangd' ? 'disabled' : 'default');
      assert.ok(settings['clangd.arguments'].includes('--log=verbose'));
      assert.equal((await readEditorSettings(root)).integration, integration);
    }
    await fs.writeFile(
      path.join(root, '.vscode/settings.json'),
      JSON.stringify({ 'C_Cpp.intelliSenseEngine': 'disabled', 'clangd.enable': false })
    );
    assert.equal((await readEditorSettings(root)).integration, undefined, 'Neither configured service is enabled');
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('custom Windhawk CompilerPath is shared by discovery, editor setup and build path resolution', async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wham-custom-toolchain-'));
  const installation = path.join(root, 'windhawk'),
    compilerRoot = path.join(installation, 'Toolchain');
  const originalHome = process.env.WINDHAWK_HOME;
  try {
    for (const file of ['bin/clang++.exe', 'bin/clangd.exe', 'include/windhawk_api.h']) {
      const target = path.join(compilerRoot, file);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.writeFile(target, 'fixture');
    }
    const project = { root, config: { ...defaults } };
    process.env.WINDHAWK_HOME = installation;
    for (const compilerPath of ['Toolchain', compilerRoot]) {
      const ini = '[Storage]\r\nCompilerPath=' + compilerPath + '\r\nEnginePath=Engine\\2.0.0\r\n';
      await fs.writeFile(
        path.join(installation, 'windhawk.ini'),
        Buffer.concat([Buffer.from([255, 254]), Buffer.from(ini, 'utf16le')])
      );
      assert.deepEqual(await readWindhawkPaths(installation), {
        compilerRoot,
        engineRoot: path.join(installation, 'Engine/2.0.0')
      });
      assert.ok((await findWindhawk()).includes(installation));
      const files = await editorConfiguration(project, {
        installationPath: installation,
        integration: 'both',
        indentStyle: 'spaces',
        indentSize: 4
      });
      const properties = JSON.parse(files.get('.vscode/c_cpp_properties.json')).configurations[0];
      assert.equal(properties.compilerPath, path.join(compilerRoot, 'bin/clang++.exe').split(path.sep).join('/'));
      assert.equal(
        properties.forcedInclude[0],
        path.join(compilerRoot, 'include/windhawk_api.h').split(path.sep).join('/')
      );
      assert.equal(
        JSON.parse(files.get('.vscode/settings.json'))['clangd.path'],
        path.join(compilerRoot, 'bin/clangd.exe').split(path.sep).join('/')
      );
      for (const [file, bytes] of files) {
        const target = path.join(root, file);
        await fs.mkdir(path.dirname(target), { recursive: true });
        await fs.writeFile(target, bytes);
      }
      assert.equal((await readEditorSettings(root)).installationPath, installation);
    }
  } finally {
    if (originalHome === undefined) delete process.env.WINDHAWK_HOME;
    else process.env.WINDHAWK_HOME = originalHome;
    await fs.rm(root, { recursive: true, force: true });
  }
});

test('setup and CLI skip output files for finished mods', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'wham-finished-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(path.join(root, 'windhawk-amalgamation.json'), JSON.stringify({ outputDirectory: null }));
  const project = await setupProject(root, { initializeGit: false });
  await assert.rejects(fs.stat(path.join(root, 'output')), /ENOENT/);
  assert.doesNotMatch(await fs.readFile(path.join(root, '.gitignore'), 'utf8'), /\/(output|null)\//);
  for (const file of ['Compiler/bin/clang++.exe', 'Compiler/bin/clangd.exe', 'Compiler/include/windhawk_api.h']) {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true });
    await fs.writeFile(path.join(root, file), '');
  }
  const files = await editorConfiguration(project, {
    ...editorDefaults,
    integration: 'clangd',
    installationPath: root
  });
  assert.equal(parse(files.get('.vscode/settings.json').toString())['search.exclude'], undefined);
  assert.ok(![...files.keys()].some(file => file.endsWith('/.clangd')));
  for (const command of ['generate', 'check'])
    assert.match(execFileSync(process.execPath, ['dist/cli.js', command, root]).toString(), /no output to generate/i);
});
