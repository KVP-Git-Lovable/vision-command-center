/**
 * Allowed-people photos for the face check. Photos live in the private
 * "baselines" bucket under <org>/<site>/<camera>/faces/<id>__<name>.jpg; the
 * on-site Vision Relay downloads them and does the face matching itself.
 */
export const FACE_RULE_PRIMITIVE = "face_allowlist";
export const MAX_ALLOWED_FACES = 10;

export function facesFolder(camera: { organization_id: string; site_id: string; id: string }) {
  return `${camera.organization_id}/${camera.site_id}/${camera.id}/faces`;
}

export function faceFileName(id: string, name: string) {
  const slug = name
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9 ._-]/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, 60);
  return `${id}__${slug || "person"}.jpg`;
}

export function faceFromFileName(fileName: string) {
  const match = /^([A-Za-z0-9-]+)__(.+)\.jpg$/.exec(fileName);
  if (!match) return null;
  return { id: match[1]!, name: match[2]!.replace(/_/g, " ") };
}

/** What the relay reports about faces in one picture. */
export type FaceReport = {
  checked: boolean;
  reason?: string | undefined;
  seen?: number | undefined;
  authorized?: string[] | undefined;
  unknown?: number | undefined;
  unsure?: number | undefined;
  best_distance?: number | null | undefined;
  authorized_recently?: boolean | undefined;
  recent_names?: string[] | undefined;
};

/**
 * Decides what the face check means for one picture:
 * - "allowed": an allowed person was recognised (now or in the last minutes)
 *   and no clearly different face is visible, so the face rule stays quiet;
 * - "stranger": a face clearly not on the allowed list is visible;
 * - "unverified": nobody allowed was recognised (face hidden, too small, or
 *   the relay could not check), so any person seen counts as unknown.
 */
export function faceOutcome(report: FaceReport | undefined) {
  if (!report || !report.checked) {
    return {
      state: "unverified" as const,
      note:
        report?.reason === "no_usable_photo"
          ? "Face check: no usable photo of an allowed person on the relay."
          : "Face check: not available from the on-site relay for this picture.",
    };
  }
  const unknown = report.unknown ?? 0;
  const names = [...new Set([...(report.authorized ?? []), ...(report.recent_names ?? [])])];
  if (unknown > 0) {
    return {
      state: "stranger" as const,
      note: `Face check: ${unknown} face${unknown === 1 ? "" : "s"} not on the allowed list${names.length ? ` (allowed person also seen: ${names.join(", ")})` : ""}.`,
    };
  }
  if ((report.authorized?.length ?? 0) > 0 || report.authorized_recently) {
    return {
      state: "allowed" as const,
      note: `Face check: allowed person recognised (${names.join(", ")}).`,
    };
  }
  return {
    state: "unverified" as const,
    note:
      (report.seen ?? 0) > 0
        ? "Face check: a face was seen but could not be matched to an allowed person."
        : "Face check: no face visible, so the person could not be confirmed as allowed.",
  };
}
