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
  /** Size of the picture the relay checked. */
  frame_width?: number | undefined;
  frame_height?: number | undefined;
  /** false: this camera alerts only on a face that is clearly not allowed. */
  no_face_alert?: boolean | undefined;
};

/** Pictures narrower than this rarely show a face big enough to recognise. */
export const MIN_FACE_PICTURE_WIDTH = 1280;

/**
 * Decides what the face check means for one picture:
 * - "allowed": an allowed person was recognised (now or in the last minutes)
 *   and no clearly different face is visible, so the face rule stays quiet;
 * - "stranger": a face clearly not on the allowed list is visible;
 * - "unverified": nobody allowed was recognised (face hidden, too small, or
 *   the relay could not check), so any person seen counts as unknown;
 * - "quiet": as unverified, but the camera is set to alert only on a face
 *   that is clearly not allowed, so the face rule stays quiet.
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
  const small =
    report.frame_width && report.frame_width < MIN_FACE_PICTURE_WIDTH
      ? ` The camera picture is only ${report.frame_width} px wide, too small to recognise faces at this distance; use the camera's main (HD) stream.`
      : "";
  const seenNote =
    (report.seen ?? 0) > 0
      ? "a face was seen but could not be matched to an allowed person"
      : "no face visible";
  if (report.no_face_alert === false) {
    return {
      state: "quiet" as const,
      note: `Face check: ${seenNote}; this camera alerts only on faces that are clearly not allowed.${small}`,
    };
  }
  return {
    state: "unverified" as const,
    note:
      ((report.seen ?? 0) > 0
        ? "Face check: a face was seen but could not be matched to an allowed person."
        : "Face check: no face visible, so the person could not be confirmed as allowed.") + small,
  };
}

/**
 * Arrivals and exits (face log): a rule of this type on a camera makes the
 * on-site relay recognise the people in the camera's photo list and log each
 * time one of them passes, with the time and a picture. No AI model call.
 */
export const FACE_LOG_PRIMITIVE = "face_log";
export const FACE_LOG_ACTION = "face_log_pass";

export function faceLogFolder(
  camera: { organization_id: string; site_id: string; id: string },
  day: string,
) {
  return `${camera.organization_id}/${camera.site_id}/${camera.id}/face-log/${day}`;
}

export type FacePass = {
  id: string;
  person: string;
  cameraId: string;
  /** When the person was first seen in this pass (ISO time). */
  at: string;
  lastSeenAt: string;
  /** Direction worked out by the relay from the person's movement, if it could. */
  direction: "in" | "out" | null;
};

export type LabelledPass<T extends FacePass = FacePass> = T & {
  label: "in" | "out";
  /** true when the label was guessed from the order of passes, not seen. */
  guessed: boolean;
};

/**
 * Labels each pass as an arrival or an exit. The relay's direction is used
 * when it has one; otherwise a person's passes on one day alternate, starting
 * with an arrival. Passes must belong to one day.
 */
export function labelPasses<T extends FacePass>(passes: T[]): LabelledPass<T>[] {
  const last = new Map<string, "in" | "out">();
  return [...passes]
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((pass) => {
      const previous = last.get(pass.person);
      const label = pass.direction ?? (previous === "in" ? "out" : "in");
      last.set(pass.person, label);
      return { ...pass, label, guessed: pass.direction === null };
    });
}

export type PersonDay = {
  person: string;
  firstIn: string | null;
  lastOut: string | null;
  inside: boolean;
  passes: number;
};

/** One line per person for a day: first arrival, last exit, and whether they are still in. */
export function summarisePeople(passes: LabelledPass[]): PersonDay[] {
  const people = new Map<string, PersonDay>();
  for (const pass of [...passes].sort((a, b) => a.at.localeCompare(b.at))) {
    const day = people.get(pass.person) ?? {
      person: pass.person,
      firstIn: null,
      lastOut: null,
      inside: false,
      passes: 0,
    };
    day.passes += 1;
    if (pass.label === "in") {
      day.firstIn ??= pass.at;
      day.inside = true;
    } else {
      day.lastOut = pass.at;
      day.inside = false;
    }
    people.set(pass.person, day);
  }
  return [...people.values()].sort((a, b) => a.person.localeCompare(b.person));
}

/** The calendar day (YYYY-MM-DD) of a time in a time zone. */
export function dayInZone(time: string | Date, timezone: string) {
  return new Date(time).toLocaleDateString("en-CA", { timeZone: timezone });
}
