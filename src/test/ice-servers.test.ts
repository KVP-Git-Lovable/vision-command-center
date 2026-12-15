import { describe, expect, it } from "vitest";
import { parseIceLinkHeader } from "@/lib/vision/ice-servers";

describe("parseIceLinkHeader", () => {
  it("reads TURN servers with credentials from MediaMTX's Link header", () => {
    const header =
      '<turn:cctv.example.com:3478>; rel="ice-server"; username="1700000000:abc"; credential="x/y+z="; credential-type="password", ' +
      '<turn:cctv.example.com:3478?transport=tcp>; rel="ice-server"; username="1700000000:abc"; credential="x/y+z="; credential-type="password"';
    expect(parseIceLinkHeader(header)).toEqual([
      { urls: "turn:cctv.example.com:3478", username: "1700000000:abc", credential: "x/y+z=" },
      {
        urls: "turn:cctv.example.com:3478?transport=tcp",
        username: "1700000000:abc",
        credential: "x/y+z=",
      },
    ]);
  });

  it("keeps STUN servers without credentials and ignores other links", () => {
    expect(
      parseIceLinkHeader('<stun:stun.example.com:3478>; rel="ice-server", </other>; rel="next"'),
    ).toEqual([{ urls: "stun:stun.example.com:3478" }]);
  });

  it("returns nothing for a missing header", () => {
    expect(parseIceLinkHeader(null)).toEqual([]);
  });
});
