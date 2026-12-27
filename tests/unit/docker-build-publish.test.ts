import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

// Contrato y ejercicio simulado de los scripts del workflow de imagen: un solo
// selector nativo rama/tag con `github.sha`, releases separadas por push,
// preview protegida antes de escribir en GHCR, GHCR normalizado, digest
// inmutable y manejo explícito de errores. No requiere .env.
const RAIZ = resolve(__dirname, "../..");
const WF = readFileSync(resolve(RAIZ, ".github/workflows/docker-build-publish.yml"), "utf8");
const DOCKERFILE = readFileSync(resolve(RAIZ, "Dockerfile"), "utf8");
const sobres: string[] = [];

afterAll(() => {
  for (const d of sobres) rmSync(d, { recursive: true, force: true });
});

function job(nombre: string): string {
  const inicio = WF.search(new RegExp(`\\n  ${nombre}:\\n`));
  if (inicio < 0) return "";
  const resto = WF.slice(inicio + 1);
  const fin = resto.slice(1).search(/\n  [a-z]+:\n/);
  return fin < 0 ? resto : resto.slice(0, fin + 1);
}

function paso(nombre: string, seccion: string = WF): string {
  const inicio = seccion.indexOf(`\n      - name: ${nombre}\n`);
  if (inicio < 0) return "";
  const resto = seccion.slice(inicio + 1);
  const fin = resto.slice(1).search(/\n      - /);
  return fin < 0 ? resto : resto.slice(0, fin + 1);
}

function scriptDePaso(nombre: string, seccion: string = WF): string {
  const bloque = paso(nombre, seccion);
  const lineas = bloque.split("\n");
  const idx = lineas.findIndex((l) => /^\s+run: \|\s*$/.test(l));
  if (idx < 0) return "";
  const indent = (lineas[idx]?.match(/^(\s*)/)?.[1] ?? "").length;
  const out: string[] = [];
  for (const l of lineas.slice(idx + 1)) {
    if (l.trim() === "") {
      out.push("");
      continue;
    }
    const ind = l.match(/^(\s*)/)?.[1]?.length ?? 0;
    if (ind <= indent) break;
    out.push(l.slice(indent + 2));
  }
  return `${out.join("\n").trimEnd()}\n`;
}

const FAKE_DOCKER = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$DOCKER_LOG"
if [ "\${1:-}" = "buildx" ] && [ "\${2:-}" = "imagetools" ]; then
  if [ "\${3:-}" = "inspect" ]; then
    if printf '%s' "\${4:-}" | grep -q '@sha256:'; then
      [ -n "\${FAKE_IMAGE_JSON:-}" ] && printf '%s\\n' "$FAKE_IMAGE_JSON"
      [ -n "\${FAKE_IMAGE_ERR:-}" ] && printf '%s\\n' "$FAKE_IMAGE_ERR" >&2
      exit "\${FAKE_IMAGE_EXIT:-0}"
    fi
    [ -n "\${FAKE_MANIFEST_JSON:-}" ] && printf '%s\\n' "$FAKE_MANIFEST_JSON"
    [ -n "\${FAKE_MANIFEST_ERR:-}" ] && printf '%s\\n' "$FAKE_MANIFEST_ERR" >&2
    exit "\${FAKE_MANIFEST_EXIT:-0}"
  fi
  if [ "\${3:-}" = "create" ]; then
    exit "\${FAKE_CREATE_EXIT:-0}"
  fi
fi
echo "docker falso: comando inesperado: $*" >&2
exit 99
`;

const FAKE_CURL = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$CURL_LOG"
exit "\${FAKE_CURL_EXIT:-0}"
`;

interface Resultado {
  status: number | null;
  stdout: string;
  stderr: string;
  outputs: Record<string, string>;
  docker: string;
  curl: string;
  env: NodeJS.ProcessEnv;
}

function ejecutar(script: string, opciones: { env?: Record<string, string>; cwd?: string } = {}): Resultado {
  const dir = mkdtempSync(join(tmpdir(), "docker-wf-test-"));
  sobres.push(dir);
  const bin = join(dir, "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "docker"), FAKE_DOCKER);
  writeFileSync(join(bin, "curl"), FAKE_CURL);
  chmodSync(join(bin, "docker"), 0o755);
  chmodSync(join(bin, "curl"), 0o755);
  const output = join(dir, "github-output");
  const dockerLog = join(dir, "docker.log");
  const curlLog = join(dir, "curl.log");
  writeFileSync(output, "");
  writeFileSync(dockerLog, "");
  writeFileSync(curlLog, "");
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    GITHUB_OUTPUT: output,
    DOCKER_LOG: dockerLog,
    CURL_LOG: curlLog,
    ...(opciones.env ?? {}),
  };
  const r = spawnSync("bash", ["--noprofile", "--norc", "-e", "-c", script], {
    cwd: opciones.cwd ?? RAIZ,
    env,
    encoding: "utf8",
  });
  const outputs: Record<string, string> = {};
  for (const linea of readFileSync(output, "utf8").split("\n")) {
    const i = linea.indexOf("=");
    if (i > 0) outputs[linea.slice(0, i)] = linea.slice(i + 1);
  }
  return {
    status: r.status,
    stdout: r.stdout ?? "",
    stderr: r.stderr ?? "",
    outputs,
    docker: readFileSync(dockerLog, "utf8"),
    curl: readFileSync(curlLog, "utf8"),
    env,
  };
}

const SHA = "0123456789abcdef0123456789abcdef01234567";
const CORTO = SHA.slice(0, 7);
const DIGEST = `sha256:${"a".repeat(64)}`;
const IMAGE = "ghcr.io/ccvantech/ferrychat";

function manifiesto(digest: string = DIGEST): string {
  return JSON.stringify({ schemaVersion: 2, mediaType: "application/vnd.oci.image.index.v1+json", digest });
}

function imagen(arch: string = "arm64", revision: string = SHA): string {
  return JSON.stringify({ os: "linux", architecture: arch, config: { Labels: { "org.opencontainers.image.revision": revision } } });
}

describe("docker-build-publish: estructura y permisos", () => {
  it("solo se dispara por tag v* o workflow_dispatch con la acción como único input", () => {
    expect(WF).toMatch(/on:\n  workflow_dispatch:\n/);
    expect(WF).toMatch(/  push:\n    tags: \["v\*"\]/);
    expect(WF).toContain("      accion:\n");
    expect(WF).not.toMatch(/^\s+rama:/m);
    expect(WF).not.toContain("inputs.rama");
    const opciones = WF.slice(WF.indexOf("        options:"), WF.indexOf("  push:"));
    for (const accion of ["automatico", "construir", "usar_existente", "solo_reiniciar"]) {
      expect(opciones).toContain(`          - ${accion}`);
    }
    expect(WF).toContain("        type: choice\n        default: automatico");
  });

  it("permissions: {} arriba del todo y cada job declara solo lo suyo", () => {
    const top = WF.indexOf("\npermissions: {}\n");
    const jobs = WF.indexOf("\njobs:\n");
    expect(top).toBeGreaterThan(0);
    expect(top).toBeLessThan(jobs);
    expect(WF.slice(0, jobs)).not.toContain("packages: write");
    const release = job("release");
    const preview = job("preview");
    expect(job("version")).toContain("permissions:\n      contents: read\n    steps:");
    expect(release).toContain("permissions:\n      contents: read\n      packages: write");
    expect(job("manifiesto")).toContain("permissions:\n      packages: write\n    steps:");
    expect(preview).toContain("permissions:\n      contents: read\n      packages: write");
  });

  it("release por push no usa el entorno preview ni credenciales de Coolify", () => {
    for (const nombre of ["version", "release", "manifiesto"]) {
      const seccion = job(nombre);
      expect(seccion, nombre).toContain("if: ${{ github.event_name == 'push' }}");
      expect(seccion, nombre).not.toContain("environment:");
      expect(seccion, nombre).not.toContain("COOLIFY");
      expect(seccion, nombre).not.toContain("preview");
    }
  });

  it("la release pide una sola aprobación de `production`, antes de escribir en GHCR", () => {
    const aprobacion = job("aprobacion");
    expect(aprobacion).toContain("if: ${{ github.event_name == 'push' }}");
    expect(aprobacion).toContain("needs: version");
    expect(aprobacion).toContain("environment:\n      name: production");
    expect(aprobacion).toContain("permissions: {}");
    // Sin matriz: una matriz pediría una aprobación por arquitectura.
    expect(aprobacion).not.toContain("matrix");
    expect(WF.match(/name: production$/gm)).toHaveLength(1);
    expect(job("release")).toContain("needs: aprobacion");
    expect(job("manifiesto")).toContain("needs: release");
    for (const nombre of ["release", "manifiesto"]) expect(job(nombre), nombre).not.toContain("always()");
    for (const nombre of ["version", "aprobacion"]) expect(job(nombre), nombre).not.toContain("packages: write");
  });

  it("construye amd64 y arm64 en runners nativos, por digest, sin QEMU ni etiquetas", () => {
    const release = job("release");
    expect(release).toMatch(/arch: amd64\n\s+runner: ubuntu-latest\n/);
    expect(release).toMatch(/arch: arm64\n\s+runner: ubuntu-24\.04-arm\n/);
    expect(release).toContain("platforms: linux/${{ matrix.arch }}");
    expect(release).toContain("push-by-digest=true,name-canonical=true,push=true");
    expect(release).not.toMatch(/^\s+tags: \$\{\{/m);
    expect(release).toContain("SOURCE_COMMIT=${{ steps.commit.outputs.sha }}");
    expect(release).toContain("labels: ${{ steps.meta.outputs.labels }}");
    expect(release).toContain("cache-to: type=gha,scope=${{ runner.arch }},mode=max");
    expect(release).toContain("ref: ${{ github.sha }}");
    expect(release).toContain("tr '[:upper:]' '[:lower:]'");
    expect(WF).not.toContain("setup-qemu-action");
  });

  it("las etiquetas de versión solo se crean cuando las dos arquitecturas terminaron bien", () => {
    const manifiestoJob = job("manifiesto");
    expect(manifiestoJob).toContain("needs: release");
    expect(manifiestoJob).not.toContain("always()");
    expect(manifiestoJob).toContain("type=semver,pattern={{version}}");
    expect(manifiestoJob).toContain("type=semver,pattern={{major}}.{{minor}}");
    expect(manifiestoJob).toContain("type=raw,value=sha-${{ steps.imagen.outputs.corto }}");
    // `latest` queda en manos de metadata-action (no lo mueve un prerelease).
    expect(WF).not.toContain("value=latest");
    expect(WF).not.toContain("latest=true\n            type=");
    expect(manifiestoJob.indexOf("- name: Unir el manifiesto")).toBeLessThan(
      manifiestoJob.indexOf("- name: Comprobar que el manifiesto trae ambas plataformas"),
    );
  });

  it("preview es un único job manual, protegido por entorno y sin versiones ni latest", () => {
    const preview = job("preview");
    expect(preview).toContain("if: ${{ github.event_name == 'workflow_dispatch' }}");
    expect(preview).toContain("environment:\n      name: preview");
    expect(preview).not.toContain("metadata-action");
    expect(preview).not.toContain("type=semver");
    expect(preview).not.toContain("value=latest");
    expect(preview).toContain("platforms: linux/arm64");
    expect(preview).toContain("push: true");
    expect(preview).toContain("${{ steps.commit.outputs.image }}:sha-arm64-${{ steps.commit.outputs.corto }}");
    expect(preview).toContain("${{ steps.commit.outputs.image }}:preview");
  });

  it("la aprobación del entorno precede a cualquier paso de GHCR o al build", () => {
    const preview = job("preview");
    const validar = preview.indexOf("- name: Validar entorno protegido y habilitación de preview");
    const checkout = preview.indexOf("uses: actions/checkout@v7");
    const login = preview.indexOf("uses: docker/login-action@v4");
    const build = preview.indexOf("- name: Construir y publicar imagen");
    const reuse = preview.indexOf("- name: Reutilizar imagen existente para preview");
    const reiniciar = preview.indexOf("- name: Reiniciar preview en Coolify");
    expect(validar).toBeGreaterThan(0);
    expect(validar).toBeLessThan(checkout);
    expect(validar).toBeLessThan(login);
    expect(validar).toBeLessThan(build);
    expect(validar).toBeLessThan(reuse);
    expect(validar).toBeLessThan(reiniciar);
    expect(preview.indexOf("environment:\n      name: preview")).toBeLessThan(validar);
  });

  it("el token de Coolify solo llega a validación y curl, nunca a builds ni GHCR", () => {
    const preview = job("preview");
    const validar = paso("Validar entorno protegido y habilitación de preview", preview);
    const reiniciar = paso("Reiniciar preview en Coolify", preview);
    expect(validar).toContain("secrets.COOLIFY_TOKEN");
    expect(reiniciar).toContain("secrets.COOLIFY_TOKEN");
    for (const nombre of [
      "Identificar commit exacto",
      "Entrar a GHCR",
      "Comprobar imagen exacta arm64 del commit",
      "Construir y publicar imagen",
      "Reutilizar imagen existente para preview",
    ]) {
      const seccion = paso(nombre, preview);
      expect(seccion, nombre).not.toBe("");
      expect(seccion, nombre).not.toContain("COOLIFY");
    }
    expect(paso("Construir y publicar imagen", preview)).not.toContain("secrets.");
  });

  it("solo_reiniciar omite GHCR/build y usa latest=false; las demás acciones latest=true", () => {
    const preview = job("preview");
    expect(preview).toContain("inputs.accion != 'solo_reiniciar'");
    const build = paso("Construir y publicar imagen", preview);
    expect(build).toContain("inputs.accion == 'construir'");
    expect(build).toContain("inputs.accion == 'automatico' && steps.existe.outputs.existe != 'true'");
    expect(build).not.toContain("solo_reiniciar");
    expect(build).not.toContain("usar_existente");
    const reuse = paso("Reutilizar imagen existente para preview", preview);
    expect(reuse).toContain("steps.existe.outputs.existe == 'true'");
    expect(reuse).toContain("inputs.accion == 'usar_existente' || inputs.accion == 'automatico'");
    const reiniciar = paso("Reiniciar preview en Coolify", preview);
    expect(reiniciar).toContain('if [ "$ACCION" = "solo_reiniciar" ]; then');
    expect(reiniciar).toContain("latest=false");
    expect(reiniciar).toContain("restart?latest=$latest");
    expect(reiniciar).not.toContain("restart?latest=true");
    expect(preview).toContain("if: ${{ inputs.accion != 'solo_reiniciar' }}");
  });
});

describe("docker-build-publish: scripts ejercitados con stubs", () => {
  it("Identificar commit exacto normaliza el owner CcVanTech a minúsculas", () => {
    const repo = mkdtempSync(join(tmpdir(), "docker-wf-git-"));
    sobres.push(repo);
    const git = (...args: string[]) => {
      const r = spawnSync("git", args, { cwd: repo, encoding: "utf8" });
      if (r.status !== 0) throw new Error(r.stderr);
      return r.stdout.trim();
    };
    git("init", "-q");
    writeFileSync(join(repo, "a.txt"), "hola\n");
    git("add", "a.txt");
    git("-c", "user.email=test@example.com", "-c", "user.name=Test", "commit", "-qm", "inicial");
    const sha = git("rev-parse", "HEAD");
    const script = scriptDePaso("Identificar commit exacto", job("preview"));
    const r = ejecutar(script, { cwd: repo, env: { GITHUB_SHA: sha, GITHUB_REPOSITORY: "CcVanTech/ferrychat" } });
    expect(r.status, r.stderr).toBe(0);
    expect(r.outputs.sha).toBe(sha);
    expect(r.outputs.corto).toBe(sha.slice(0, 7));
    expect(r.outputs.image).toBe(IMAGE);
  });

  it("Comprobar imagen: manifiesto ausente => existe=false; red/auth => falla sin ocultar el error", () => {
    const script = scriptDePaso("Comprobar imagen exacta arm64 del commit", job("preview"));
    const base = { GITHUB_REPOSITORY: "CcVanTech/ferrychat", SHA, CORTO };
    const ausente = ejecutar(script, {
      env: { ...base, FAKE_MANIFEST_EXIT: "1", FAKE_MANIFEST_ERR: "ERROR: failed to resolve source metadata: not found" },
    });
    expect(ausente.status, ausente.stderr).toBe(0);
    expect(ausente.outputs).toMatchObject({ existe: "false", digest: "", ref: "" });
    expect(ausente.stdout).toContain("No existe el manifiesto");
    expect(ausente.docker).toContain(`inspect ${IMAGE}:sha-arm64-${CORTO} --format {{json .Manifest}}`);

    for (const error of ["ERROR: unauthorized: authentication required", "dial tcp: i/o timeout"]) {
      const fallo = ejecutar(script, {
        env: { ...base, FAKE_MANIFEST_EXIT: "1", FAKE_MANIFEST_ERR: error },
      });
      expect(fallo.status, error).not.toBe(0);
      expect(fallo.stderr).toContain("No se pudo consultar");
      expect(fallo.stderr).toContain(error);
      expect(fallo.outputs.existe).toBeUndefined();
    }
  });

  it("Comprobar imagen: valida digest inmutable, plataforma arm64 y revisión antes de reutilizar", () => {
    const script = scriptDePaso("Comprobar imagen exacta arm64 del commit", job("preview"));
    const base = { GITHUB_REPOSITORY: "CcVanTech/ferrychat", SHA, CORTO };
    const ok = ejecutar(script, {
      env: { ...base, FAKE_MANIFEST_JSON: manifiesto(), FAKE_IMAGE_JSON: imagen() },
    });
    expect(ok.status, ok.stderr).toBe(0);
    expect(ok.outputs).toMatchObject({ existe: "true", digest: DIGEST, ref: `${IMAGE}@${DIGEST}` });
    expect(ok.docker).toContain(`inspect ${IMAGE}@${DIGEST} --format {{json .Image}}`);
    expect(ok.docker).not.toContain("CcVanTech");

    const amd64 = ejecutar(script, {
      env: { ...base, FAKE_MANIFEST_JSON: manifiesto(), FAKE_IMAGE_JSON: imagen("amd64") },
    });
    expect(amd64.status, amd64.stderr).toBe(0);
    expect(amd64.outputs).toMatchObject({ existe: "false", digest: "", ref: "" });
    expect(amd64.stdout).toContain("no es linux/arm64");

    const otroSha = ejecutar(script, {
      env: { ...base, FAKE_MANIFEST_JSON: manifiesto(), FAKE_IMAGE_JSON: imagen("arm64", "f".repeat(40)) },
    });
    expect(otroSha.status, otroSha.stderr).toBe(0);
    expect(otroSha.outputs.existe).toBe("false");

    const digestMalo = ejecutar(script, {
      env: { ...base, FAKE_MANIFEST_JSON: manifiesto("no-es-digest") },
    });
    expect(digestMalo.status).not.toBe(0);
    expect(digestMalo.stderr).toContain("digest sha256 válido");

    const errorDigest = ejecutar(script, {
      env: { ...base, FAKE_MANIFEST_JSON: manifiesto(), FAKE_IMAGE_EXIT: "1", FAKE_IMAGE_ERR: "ERROR: denied: forbidden" },
    });
    expect(errorDigest.status).not.toBe(0);
    expect(errorDigest.stderr).toContain("denied: forbidden");
  });

  it("Reutilizar imagen: exige digest válido y mueve preview con la referencia inmutable", () => {
    const script = scriptDePaso("Reutilizar imagen existente para preview", job("preview"));
    const ok = ejecutar(script, {
      env: { GITHUB_REPOSITORY: "CcVanTech/ferrychat", DIGEST, SHA },
    });
    expect(ok.status, ok.stderr).toBe(0);
    expect(ok.docker.trim()).toBe(`buildx imagetools create --tag ${IMAGE}:preview ${IMAGE}@${DIGEST}`);
    expect(ok.docker).not.toContain("CcVanTech");
    expect(ok.docker).not.toContain("sha-arm64");

    const malo = ejecutar(script, {
      env: { GITHUB_REPOSITORY: "CcVanTech/ferrychat", DIGEST: "sha256:123", SHA },
    });
    expect(malo.status).not.toBe(0);
    expect(malo.stderr).toContain("Digest inválido");
    expect(malo.docker.trim()).toBe("");
  });

  it("Validar entorno falla cerrado si falta PREVIEW_ENABLED y no filtra el token", () => {
    const script = scriptDePaso("Validar entorno protegido y habilitación de preview", job("preview"));
    const valido = {
      ACCION: "automatico",
      PREVIEW_ENABLED: "true",
      COOLIFY_URL: "https://coolify.example",
      COOLIFY_SERVICE_UUID: "abc-123",
      COOLIFY_TOKEN: "token-secreto-xyz",
    };
    const ok = ejecutar(script, { env: valido });
    expect(ok.status, ok.stderr).toBe(0);
    expect(ok.stdout + ok.stderr).not.toContain("token-secreto-xyz");

    const sinFlag = ejecutar(script, { env: { ...valido, PREVIEW_ENABLED: "" } });
    expect(sinFlag.status).not.toBe(0);
    expect(sinFlag.stderr).toContain("Preview deshabilitada");
    expect(sinFlag.stderr).toContain("PREVIEW_ENABLED=true");

    const sinToken = ejecutar(script, { env: { ...valido, COOLIFY_TOKEN: "" } });
    expect(sinToken.status).not.toBe(0);
    expect(sinToken.stderr).toContain("Falta el secreto COOLIFY_TOKEN");

    const accionMala = ejecutar(script, { env: { ...valido, ACCION: "otra" } });
    expect(accionMala.status).not.toBe(0);
    expect(accionMala.stderr).toContain("Acción no permitida");
  });

  it("Reiniciar preview: solo_reiniciar pide latest=false y el resto latest=true, sin imprimir el token", () => {
    const script = scriptDePaso("Reiniciar preview en Coolify", job("preview"));
    const base = {
      COOLIFY_URL: "https://coolify.example/",
      COOLIFY_SERVICE_UUID: "abc-123",
      COOLIFY_TOKEN: "token-secreto-xyz",
    };
    const solo = ejecutar(script, { env: { ...base, ACCION: "solo_reiniciar" } });
    expect(solo.status, solo.stderr).toBe(0);
    expect(solo.curl).toContain("https://coolify.example/api/v1/services/abc-123/restart?latest=false");
    expect(solo.stdout + solo.stderr).not.toContain("token-secreto-xyz");

    const normal = ejecutar(script, { env: { ...base, ACCION: "automatico" } });
    expect(normal.status, normal.stderr).toBe(0);
    expect(normal.curl).toContain("https://coolify.example/api/v1/services/abc-123/restart?latest=true");

    const http = ejecutar(script, { env: { ...base, COOLIFY_URL: "http://coolify.example", ACCION: "automatico" } });
    expect(http.status).not.toBe(0);
    expect(http.curl.trim()).toBe("");
  });
});

describe("docker-build-publish: scripts de la release con stubs", () => {
  const OTRO = "b".repeat(64);

  it("el tag debe ser exactamente v + version de package.json", () => {
    const script = scriptDePaso("Exigir que el tag coincida con package.json", job("version"));
    const dir = mkdtempSync(join(tmpdir(), "docker-wf-version-"));
    sobres.push(dir);
    writeFileSync(join(dir, "package.json"), JSON.stringify({ version: "3.0.0" }));
    const ok = ejecutar(script, { cwd: dir, env: { GITHUB_REF: "refs/tags/v3.0.0" } });
    expect(ok.status, ok.stderr).toBe(0);
    for (const ref of ["refs/tags/v3.0.1", "refs/tags/v3.0", "refs/tags/v3.0.0-rc.1", "refs/heads/main"]) {
      const mal = ejecutar(script, { cwd: dir, env: { GITHUB_REF: ref } });
      expect(mal.status, ref).not.toBe(0);
      expect(mal.stderr).toContain("no coincide");
    }
  });

  it("une los dos digests con todas las etiquetas y falla si falta uno", () => {
    const script = scriptDePaso("Unir el manifiesto y etiquetar", job("manifiesto"));
    const digests = (nombres: string[]) => {
      const dir = mkdtempSync(join(tmpdir(), "docker-wf-digests-"));
      sobres.push(dir);
      for (const n of nombres) writeFileSync(join(dir, n), "");
      return dir;
    };
    const env = { IMAGE, TAGS: `${IMAGE}:3.0.0\n${IMAGE}:latest` };
    const uno = "a".repeat(64);
    const ok = ejecutar(script, { env: { ...env, DIGESTS: digests([uno, OTRO]) } });
    expect(ok.status, ok.stderr).toBe(0);
    expect(ok.docker.trim()).toBe(
      `buildx imagetools create --tag ${IMAGE}:3.0.0 --tag ${IMAGE}:latest ${IMAGE}@sha256:${uno} ${IMAGE}@sha256:${OTRO}`,
    );
    for (const nombres of [[uno], ["no-es-digest", uno]]) {
      const mal = ejecutar(script, { env: { ...env, DIGESTS: digests(nombres) } });
      expect(mal.status, nombres.join()).not.toBe(0);
      expect(mal.docker.trim()).toBe("");
    }
  });

  it("falla si el manifiesto publicado no trae las dos plataformas", () => {
    const script = scriptDePaso("Comprobar que el manifiesto trae ambas plataformas", job("manifiesto"));
    const indice = (...archs: string[]) =>
      JSON.stringify({ manifests: archs.map((architecture) => ({ platform: { os: "linux", architecture } })) });
    const ok = ejecutar(script, { env: { REF: `${IMAGE}:3.0.0`, FAKE_MANIFEST_JSON: indice("amd64", "arm64", "unknown") } });
    expect(ok.status, ok.stderr).toBe(0);
    for (const solo of ["amd64", "arm64"]) {
      const mal = ejecutar(script, { env: { REF: `${IMAGE}:3.0.0`, FAKE_MANIFEST_JSON: indice(solo) } });
      expect(mal.status, solo).not.toBe(0);
      expect(mal.stderr).toContain("no contiene linux/");
    }
  });
});

describe("docker-build-publish: migraciones y documentación", () => {
  it("no simula consulta de BD ni quita las migraciones automáticas", () => {
    expect(WF).not.toContain("DATABASE_URL");
    expect(WF).not.toContain("psql");
    expect(WF).not.toContain("POSTGRES");
    expect(DOCKERFILE).toContain('CMD ["sh", "-c", "node migrate.mjs && node server.js"]');
  });

  it("la documentación exige revisores, restricciones, habilitación explícita, retirar token y BD aislada", () => {
    const README = readFileSync(resolve(RAIZ, "README.md"), "utf8");
    const inicio = README.indexOf("### Preview y releases de la imagen");
    expect(inicio).toBeGreaterThan(0);
    const doc = README.slice(inicio, inicio + 6500).replace(/\s+/g, " ");
    for (const texto of [
      "entorno protegido `preview`",
      "la aprobación ocurre **antes** de cualquier escritura en GHCR",
      "ghcr.io/${GITHUB_REPOSITORY,,}",
      "Required reviewers",
      "Deployment branches and tags",
      "feat/issue-14-tanda-1",
      "PREVIEW_ENABLED=true",
      "falla cerrado",
      "retira `COOLIFY_TOKEN`",
      "workflow anterior",
      "Revisa el código de la rama",
      "base de datos aislada",
      "latest=false",
      "no se verificó contra una instancia real",
      "ni garantiza una versión exacta",
      "no consulta la base de datos",
      "node migrate.mjs && node server.js",
    ]) {
      expect(doc, texto).toContain(texto);
    }
  });
});
