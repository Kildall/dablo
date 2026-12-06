import type { User as ApiUser, RelationshipStatus } from "stoat-api";
import type { Mock } from "vitest";
import { beforeEach, describe, expect, test, vi } from "vitest";

import { Client } from "../Client.js";

import { handleEvent } from "./v1.js";

const noop = () => {};

function apiUser(id: string, relationship: RelationshipStatus): ApiUser {
  return {
    _id: id,
    username: id,
    discriminator: "0001",
    relationship,
    online: false,
    privileged: false,
  } as ApiUser;
}

describe("userRelationshipChanged", () => {
  let client: Client;
  let listener: Mock;

  beforeEach(() => {
    client = new Client();
    listener = vi.fn();
    client.on("userRelationshipChanged", listener);
  });

  test("a request from an unknown user reports None -> Incoming", async () => {
    await handleEvent(
      client,
      {
        type: "UserRelationship",
        user: apiUser("U1", "Incoming"),
        status: "Incoming",
      },
      noop,
    );
    expect(listener).toHaveBeenCalledWith(
      client.users.get("U1"),
      "None",
      "Incoming",
    );
  });

  test("accepting reports Outgoing -> Friend for a cached user", async () => {
    client.users.getOrCreate("U2", apiUser("U2", "Outgoing"));
    await handleEvent(
      client,
      {
        type: "UserRelationship",
        user: apiUser("U2", "Friend"),
        status: "Friend",
      },
      noop,
    );
    expect(listener).toHaveBeenCalledWith(
      client.users.get("U2"),
      "Outgoing",
      "Friend",
    );
    expect(client.users.get("U2")!.relationship).toBe("Friend");
  });

  test("an event that does not change the relationship emits nothing", async () => {
    client.users.getOrCreate("U3", apiUser("U3", "Friend"));
    await handleEvent(
      client,
      {
        type: "UserRelationship",
        user: apiUser("U3", "Friend"),
        status: "Friend",
      },
      noop,
    );
    expect(listener).not.toHaveBeenCalled();
  });

  test("removal to None keeps the user in the cache", async () => {
    client.users.getOrCreate("U4", apiUser("U4", "Friend"));
    await handleEvent(
      client,
      { type: "UserRelationship", user: apiUser("U4", "None"), status: "None" },
      noop,
    );
    expect(listener).toHaveBeenCalledWith(
      client.users.get("U4"),
      "Friend",
      "None",
    );
    expect(client.users.has("U4")).toBe(true);
  });
});
