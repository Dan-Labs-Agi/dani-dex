const CODE_BADGES = new Set([
  "c",
  "cc",
  "cpp",
  "cs",
  "css",
  "go",
  "html",
  "java",
  "js",
  "jsx",
  "json",
  "md",
  "php",
  "py",
  "rb",
  "rs",
  "sql",
  "swift",
  "ts",
  "tsx",
  "vue",
]);

const DOCUMENT_BADGES = new Set(["doc", "docx", "odt", "pdf", "rtf"]);
const IMAGE_BADGES = new Set(["avif", "gif", "heic", "jpeg", "jpg", "png", "svg", "webp"]);
const ARCHIVE_BADGES = new Set(["7z", "gz", "rar", "tar", "zip"]);
const DATA_BADGES = new Set(["csv", "ods", "xls", "xlsx"]);
const PRESENTATION_BADGES = new Set(["odp", "ppt", "pptx"]);
const MEDIA_BADGES = new Set(["avi", "flac", "m4a", "mkv", "mov", "mp3", "mp4", "ogg", "wav", "webm"]);
const BADGED_EXTENSIONS = new Set([
  ...CODE_BADGES,
  ...DOCUMENT_BADGES,
  ...IMAGE_BADGES,
  ...ARCHIVE_BADGES,
  ...DATA_BADGES,
  ...PRESENTATION_BADGES,
  ...MEDIA_BADGES,
]);

export type FileReferenceTone = "source" | "script" | "markup" | "style" | "data" | "document" | "media" | "default";

const BLUE_EXTENSIONS = new Set(["c", "cc", "cpp", "md", "py", "ts", "tsx", "doc", "docx", "odt", "rtf"]);
const YELLOW_EXTENSIONS = new Set(["js", "jsx", "json", ...ARCHIVE_BADGES]);
const ORANGE_EXTENSIONS = new Set(["html", "java", "rs", "swift", ...PRESENTATION_BADGES]);
const TEAL_EXTENSIONS = new Set(["css", "go", "sql"]);
const GREEN_EXTENSIONS = new Set(["vue", ...DATA_BADGES]);
const RED_EXTENSIONS = new Set(["rb", "pdf"]);
const PINK_EXTENSIONS = new Set([...IMAGE_BADGES, ...MEDIA_BADGES]);

function fileReferenceExtension(name: string): string {
  return name.split(".").at(-1)?.toLocaleLowerCase() ?? "";
}

export function fileReferenceBadge(name: string): string | null {
  const extension = fileReferenceExtension(name);
  return BADGED_EXTENSIONS.has(extension) ? extension.slice(0, 4).toLocaleUpperCase() : null;
}

export function fileReferenceTone(name: string): FileReferenceTone {
  const extension = fileReferenceExtension(name);
  if (BLUE_EXTENSIONS.has(extension)) return "source";
  if (YELLOW_EXTENSIONS.has(extension)) return "script";
  if (ORANGE_EXTENSIONS.has(extension)) return "markup";
  if (TEAL_EXTENSIONS.has(extension)) return "style";
  if (GREEN_EXTENSIONS.has(extension)) return "data";
  if (RED_EXTENSIONS.has(extension)) return "document";
  if (PINK_EXTENSIONS.has(extension)) return "media";
  return "default";
}

export function fileReferenceName(path: string): string {
  const name = path.replaceAll("\\", "/").split("/").at(-1) || "file";
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

export function isFileReference(value: string): boolean {
  if (!value || /[\0\r\n]/u.test(value) || /[/\\]$/u.test(value)) return false;
  const name = fileReferenceName(value);
  if (/^(Dockerfile|Makefile|\.gitignore)$/iu.test(name)) return true;
  return /\.(?:avif|bash|c|conf|cpp|cs|css|csv|env|fish|gif|go|h|heic|hpp|html?|ini|java|jpe?g|jsx?|json|kt|kts|log|markdown|md|pdf|php|png|ps1|py|rb|rs|scala|sh|sql|svg|swift|toml|tsx?|txt|webp|xml|ya?ml|zsh)$/iu.test(
    name,
  );
}

const COMMAND_WORDS = new Set([
  "awk",
  "bash",
  "bun",
  "bunx",
  "cargo",
  "cat",
  "cd",
  "chmod",
  "chown",
  "clang",
  "cmd",
  "convert",
  "copy",
  "cp",
  "curl",
  "dart",
  "del",
  "deno",
  "diff",
  "dir",
  "docker",
  "dotnet",
  "echo",
  "env",
  "erase",
  "eslint",
  "explorer",
  "ffmpeg",
  "find",
  "findstr",
  "gcc",
  "gh",
  "git",
  "go",
  "grep",
  "head",
  "java",
  "javac",
  "jest",
  "jq",
  "kubectl",
  "less",
  "ln",
  "ls",
  "magick",
  "mkdir",
  "mklink",
  "move",
  "mv",
  "nano",
  "node",
  "notepad",
  "npm",
  "npx",
  "open",
  "pandoc",
  "perl",
  "php",
  "pip",
  "pip3",
  "pnpm",
  "powershell",
  "prettier",
  "printf",
  "pwsh",
  "py",
  "pytest",
  "python",
  "python3",
  "ren",
  "rename",
  "rg",
  "rm",
  "rmdir",
  "robocopy",
  "rsync",
  "ruby",
  "ruff",
  "rustc",
  "scp",
  "sed",
  "sh",
  "sort",
  "source",
  "ssh",
  "start",
  "stat",
  "sudo",
  "tail",
  "tar",
  "tee",
  "touch",
  "tsc",
  "tsx",
  "type",
  "unzip",
  "uv",
  "uvx",
  "vi",
  "vim",
  "vitest",
  "wc",
  "wget",
  "wsl",
  "xcopy",
  "xdg-open",
  "yarn",
  "zip",
  "zsh",
]);

const COMMAND_SIGN =
  /[<>|"]|&&|\s--?\p{L}|^[$&]\s|^\$[a-z]\w*\s*=|^[A-Z_][A-Z\d_]+=\S*\s|^\S*[/\\]s?bin[/\\]\S+\s|\.(?:bat|cmd|exe|ps1|py|sh)\s/iu;

const POWERSHELL_COMMAND =
  /^(?:Add|Clear|Compare|Compress|Convert|ConvertFrom|ConvertTo|Copy|Expand|Export|Format|Get|Import|Invoke|Measure|Move|New|Out|Read|Remove|Rename|Resolve|Select|Set|Show|Sort|Split|Start|Stop|Tee|Test|Unblock|Update|Write)-(?:Acl|Archive|ChildItem|Clixml|Command|Content|Csv|Expression|File|FileHash|Host|Html|Item|ItemProperty|Json|Location|Object|Output|Path|Process|RestMethod|String|WebRequest|Xml)$/iu;

export function isCommandLine(value: string): boolean {
  const line = value.trim();
  if (COMMAND_SIGN.test(line)) return true;
  const [first = "", ...rest] = line.split(/[\s;]+/u);
  return rest.length > 0 && (COMMAND_WORDS.has(first) || POWERSHELL_COMMAND.test(first));
}
