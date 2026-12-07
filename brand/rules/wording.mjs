// Task 3: the spec's "Wording" table. Texts about Stoat's own service are removed,
// links to Stoat-run sites are removed or point at Dablo's repository. Runs after
// name.mjs, so anchors carry "Dablo" where upstream says "Stoat". Removed UI takes
// its now-unused imports and variables with it (prettier's organize-imports and
// eslint would flag them). Files of unmounted components stay on disk: the layer
// never deletes, and brand/test/wording.test.mjs proves nothing imports them.
import { substitute } from "../engine.mjs";

const C = "packages/client";
const DABLO = "https://github.com/Kildall/dablo";
const ISSUES = `${DABLO}/issues`;

// A substitute whose replacement is empty.
const remove = (id, file, find) => substitute({ id, file, find, replace: "" });

const INDEX = `${C}/src/index.tsx`;
const AUTH_PAGE = `${C}/components/auth/src/AuthPage.tsx`;
const HOME = `${C}/src/interface/Home.tsx`;
const FEEDBACK = `${C}/components/app/interface/settings/user/Feedback.tsx`;
const USER_SETTINGS = `${C}/components/app/interface/settings/UserSettings.tsx`;
const LANGUAGE = `${C}/components/app/interface/settings/user/Language.tsx`;
const BADGES = `${C}/components/ui/components/features/profiles/ProfileBadges.tsx`;
const LOADING = `${C}/components/ui/components/design/LoadingScreen.tsx`;
const GIFS = `${C}/components/ui/components/features/messaging/composition/picker/GifPicker.tsx`;

// "Get Dablo for Android", "Dablo works best as an app": the Android nag and the
// login page's app upsell are unmounted.
const appUpsell = [
  remove("wording/android-nag-import", INDEX, 'import { AndroidNag } from "./AndroidNag";\n'),
  remove("wording/android-nag-mount", INDEX, "                  <AndroidNag />\n"),
  remove("wording/auth-upsell-import", AUTH_PAGE, 'import { AppUpsell } from "./AppUpsell";\n'),
  remove("wording/auth-upsell-mount", AUTH_PAGE, "          <AppUpsell />\n"),
];

// Login footer: Terms, Privacy, Help and Bluesky go; GitHub points at Dablo.
const loginFooter = [
  remove(
    "wording/auth-footer-legal",
    AUTH_PAGE,
    `            <nav aria-label="Legal">
              <a href="https://stoat.chat/terms" target="_blank">
                <Trans>Terms</Trans>
              </a>
              <a href="https://stoat.chat/privacy" target="_blank">
                <Trans>Privacy</Trans>
              </a>
              <a href="https://support.stoat.chat/" target="_blank">
                <Trans>Help</Trans>
              </a>
            </nav>
`,
  ),
  remove(
    "wording/auth-footer-bluesky",
    AUTH_PAGE,
    `              <a
                href="https://bsky.app/profile/stoat.chat"
                target="_blank"
                aria-label="Bluesky"
              >
                <Bluesky width={20} height={20} />
              </a>
`,
  ),
  remove("wording/auth-footer-bluesky-import", AUTH_PAGE, 'import Bluesky from "./flows/bluesky.svg?component-solid";\n'),
  substitute({
    id: "wording/auth-footer-github",
    file: AUTH_PAGE,
    find: 'href="https://github.com/stoatchat"',
    replace: `href="${DABLO}"`,
  }),
];

// Home: the Lounge, Donate and Discover buttons go.
const LOUNGE_DESCRIPTION = `<Trans>
                      You can report issues and discuss improvements with us
                      directly here.
                    </Trans>`;
const home = [
  substitute({
    id: "wording/home-import-solid",
    file: HOME,
    find: 'import { Match, Show, Switch } from "solid-js";',
    replace: 'import { Show } from "solid-js";',
  }),
  remove("wording/home-import-invite", HOME, 'import { PublicChannelInvite } from "@stoat/lib";\n'),
  remove("wording/home-import-instance", HOME, 'import { useInstance } from "@revolt/instance";\n'),
  remove(
    "wording/home-lounge-state",
    HOME,
    `  const instance = useInstance();

  // check if we're stoat.chat; if so, check if the user is in the Lounge
  const showLoungeButton = instance.isStoat;
  const isInLounge =
    client()!.servers.get("01F7ZSBSFHQ8TA81725KQCSDDP") !== undefined;
`,
  ),
  remove(
    "wording/home-lounge",
    HOME,
    `            <Switch fallback={null}>
              <Match when={showLoungeButton && isInLounge}>
                <CategoryButton
                  onClick={() => navigate("/server/01F7ZSBSFHQ8TA81725KQCSDDP")}
                  description={
                    ${LOUNGE_DESCRIPTION}
                  }
                  icon={<Symbol fill>groups_3</Symbol>}
                >
                  <Trans>Go to the Dablo Lounge</Trans>
                </CategoryButton>
              </Match>
              <Match when={showLoungeButton && !isInLounge}>
                <CategoryButton
                  onClick={() => {
                    client()
                      .api.get("/invites/Testers")
                      .then((invite) =>
                        PublicChannelInvite.from(client(), invite),
                      )
                      .then((invite) => openModal({ type: "invite", invite }));
                  }}
                  description={
                    ${LOUNGE_DESCRIPTION}
                  }
                  icon={<Symbol fill>groups_3</Symbol>}
                >
                  <Trans>Join the Dablo Lounge</Trans>
                </CategoryButton>
              </Match>
            </Switch>
`,
  ),
  remove(
    "wording/home-donate",
    HOME,
    `            <CategoryButton
              variant="tertiary"
              onClick={() => window.open("https://ko-fi.com/stoatchat")}
              description={
                <Trans>Support the project by donating - thank you!</Trans>
              }
              icon={<Symbol fill>payments</Symbol>}
            >
              <Trans>Donate to Dablo</Trans>
            </CategoryButton>
`,
  ),
  remove(
    "wording/home-discover",
    HOME,
    `            <Show when={instance.isStoat}>
              <CategoryButton
                onClick={() => navigate("/discover")}
                description={
                  <Trans>
                    Find a community based on your hobbies or interests.
                  </Trans>
                }
                icon={<Symbol fill>explore</Symbol>}
              >
                <Trans>Discover Dablo</Trans>
              </CategoryButton>
            </Show>
`,
  ),
];

// The Discover page embeds Stoat's discovery site (stt.gg); its entry points are
// gone or isStoat-only, so the route goes too.
const discover = [
  remove("wording/discover-import", INDEX, 'import { Discover } from "./interface/Discover";\n'),
  remove("wording/discover-route", INDEX, '      <Route path="/discover/*" component={Discover} />\n'),
];

// Server settings: the Discover entry opens an empty page, as its content
// (shared/Discoverable.tsx) is isStoat-only. Nothing else opens that page; its
// render case stays, unreachable.
const serverSettings = [
  remove(
    "wording/server-settings-discover",
    `${C}/components/app/interface/settings/ServerSettings.tsx`,
    `            {
              id: "discover",
              hidden: !(server.ownerId === user()?.id),
              icon: <Symbol size={20}>public</Symbol>,
              title: <Trans>Discover</Trans>,
            },
`,
  ),
];

// Settings, Feedback: the three GitHub links point at Dablo's issues; the Lounge
// entries go, and with them everything the page used only for them. The shorter
// link fits on one line, as prettier formats it.
const issueLink = (href) => `        <Link
          href="${href}"
          target="_blank"
        >
`;
const ISSUE_LINK = `        <Link href="${ISSUES}" target="_blank">
`;
const feedback = [
  substitute({
    id: "wording/feedback-imports",
    file: FEEDBACK,
    find: `import { useNavigate } from "@solidjs/router";
import { Match, Switch } from "solid-js";

import { Trans } from "@lingui/solid/macro";
import { PublicChannelInvite } from "@stoat/lib";
import { styled } from "styled-system/jsx";

import { useClient } from "@revolt/client";
import { useInstance } from "@revolt/instance";
import { useModals } from "@revolt/modal";
import { CategoryButton, Column, Symbol } from "@revolt/ui";
`,
    replace: `import { Trans } from "@lingui/solid/macro";
import { styled } from "styled-system/jsx";

import { CategoryButton, Column, Symbol } from "@revolt/ui";
`,
  }),
  remove(
    "wording/feedback-lounge-state",
    FEEDBACK,
    `  const { openModal, pop } = useModals();
  const navigate = useNavigate();
  const client = useClient();
  const instance = useInstance();

  const showLoungeButton = instance.isStoat;
  const isInLounge =
    client()!.servers.get("01F7ZSBSFHQ8TA81725KQCSDDP") !== undefined;

`,
  ),
  remove(
    "wording/feedback-lounge",
    FEEDBACK,
    `        <Switch fallback={null}>
          <Match when={showLoungeButton && isInLounge}>
            <CategoryButton
              onClick={() => {
                navigate("/server/01F7ZSBSFHQ8TA81725KQCSDDP");
                pop();
              }}
              description={
                <Trans>
                  You can report issues and discuss improvements with us
                  directly here.
                </Trans>
              }
              icon={<Symbol>groups_3</Symbol>}
            >
              <Trans>Go to the Dablo Lounge</Trans>
            </CategoryButton>
          </Match>
          <Match when={showLoungeButton && !isInLounge}>
            <CategoryButton
              onClick={() => {
                client()
                  .api.get("/invites/Testers")
                  .then((invite) => PublicChannelInvite.from(client(), invite))
                  .then((invite) => openModal({ type: "invite", invite }));
              }}
              description={
                <Trans>
                  You can report issues and discuss improvements with us
                  directly here.
                </Trans>
              }
              icon={<Symbol>groups_3</Symbol>}
            >
              <Trans>Join the Dablo Lounge</Trans>
            </CategoryButton>
          </Match>
        </Switch>
`,
  ),
  substitute({
    id: "wording/feedback-suggestions",
    file: FEEDBACK,
    find: issueLink("https://github.com/orgs/stoatchat/discussions/categories/feature-suggestions"),
    replace: ISSUE_LINK,
  }),
  substitute({
    id: "wording/feedback-feedback",
    file: FEEDBACK,
    find: issueLink("https://github.com/orgs/stoatchat/discussions/categories/feedback"),
    replace: ISSUE_LINK,
  }),
  substitute({
    id: "wording/feedback-bug-tracker",
    file: FEEDBACK,
    find: issueLink("https://github.com/stoatchat/for-web/issues?q=is%3Aissue%20state%3Aopen%20type%3ABug"),
    replace: ISSUE_LINK,
  }),
];

// Settings sidebar: "Source Code" points at Dablo (AGPL). "What's New" showed
// Stoat's own changelog (changelog.stoat.chat): the entry goes, and the popup
// after login only runs on Stoat's instance.
const settings = [
  substitute({
    id: "wording/settings-source-code",
    file: USER_SETTINGS,
    find: 'href: "https://github.com/stoatchat",',
    replace: `href: "${DABLO}",`,
  }),
  remove(
    "wording/settings-whats-new",
    USER_SETTINGS,
    `            {
              onClick: async () => {
                const changelog = await fetchLatestChangelog();
                if (!changelog) return;
                openModal({ type: "changelog", changelog });
              },
              icon: <Symbol size={20}>campaign</Symbol>,
              title: <Trans>What's New</Trans>,
            },
`,
  ),
  remove("wording/settings-whats-new-import", USER_SETTINGS, 'import { fetchLatestChangelog } from "@revolt/modal/modals/Changelog";\n'),
  substitute({
    id: "wording/settings-whats-new-modal",
    file: USER_SETTINGS,
    find: "    const { pop, openModal } = useModals();\n",
    replace: "    const { pop } = useModals();\n",
  }),
  substitute({
    id: "wording/changelog-popup",
    file: `${C}/components/client/index.tsx`,
    find: "    if (!controller.isLoggedIn() || fetchedChangelog) return;\n",
    replace: "    if (!instance.isStoat || !controller.isLoggedIn() || fetchedChangelog)\n      return;\n",
  }),
];

// Settings, Language: the link to Stoat's translation site goes.
const language = [
  remove(
    "wording/language-contribute",
    LANGUAGE,
    `      <CategoryButton.Group>
        <ContributeLanguageLink />
      </CategoryButton.Group>
`,
  ),
  remove(
    "wording/language-contribute-link",
    LANGUAGE,
    `
/**
 * Language contribution link
 */
function ContributeLanguageLink() {
  return (
    <a href="https://translate.stoat.chat/projects/revolt/" target="_blank">
      <CategoryButton
        action="external"
        icon={<Symbol size={22}>translate</Symbol>}
        ignoreClick
        description={
          <Trans>Help contribute to an existing or new language</Trans>
        }
      >
        <Trans>Contribute a language</Trans>
      </CategoryButton>
    </a>
  );
}
`,
  ),
];

// Settings, My Bots: the entry that only linked to Stoat's developer docs goes
// ("Learn more about how to create bots on Dablo" has nowhere to point).
const bots = [
  remove(
    "wording/bots-developer-docs",
    `${C}/components/app/interface/settings/user/bots/MyBots.tsx`,
    `      <CategoryButton
        action="external"
        icon={<Symbol size={22}>library_books</Symbol>}
        onClick={() => window.open("https://developers.stoat.chat", "_blank")}
        description={
          <Trans>Learn more about how to create bots on Dablo.</Trans>
        }
      >
        <Trans>Developer Documentation</Trans>
      </CategoryButton>
`,
  ),
];

// Profile card: Stoat-team badges (founder, developer, donor, translator) are
// hidden; the card only shows when a badge it still displays is set.
const badge = (flag, tooltip, src) => `          <Show when={props.user.badges & UserBadges.${flag}}>
            <img
              use:floating={{
                tooltip: {
                  placement: "top",
                  content: t\`${tooltip}\`,
                },
              }}
              src={${src}}
            />
          </Show>
`;
const badges = [
  ["Founder", "Dablo Founder", "badgeFounder", "founder"],
  ["Developer", "Dablo Developer", "badgeDeveloper", "developer"],
  ["Supporter", "Donated to Dablo", "badgeSupporter", "supporter"],
  ["Translator", "Helped translate Dablo", "badgeTranslator", "translator"],
].flatMap(([flag, tooltip, src, svg]) => [
  remove(`wording/badge-${svg}`, BADGES, badge(flag, tooltip, src)),
  remove(`wording/badge-${svg}-import`, BADGES, `import ${src} from "../../../../../public/assets/badges/${svg}.svg";\n`),
]);
badges.push(
  substitute({
    id: "wording/badge-card",
    file: BADGES,
    find: "    <Show when={props.user.badges}>\n",
    replace: `    <Show
      when={
        props.user.badges &
        ~(
          UserBadges.Founder |
          UserBadges.Developer |
          UserBadges.Supporter |
          UserBadges.Translator
        )
      }
    >
`,
  }),
);

// Sign-up and check-email flows.
const authFlows = [
  remove(
    "wording/create-privacy-link",
    `${C}/components/auth/src/flows/FlowCreate.tsx`,
    `        <a
          href="https://stoat.chat/privacy"
          target="_blank"
          rel="noopener noreferrer"
          tabIndex={-1} // redundant for kb nav -> another link in footer
        >
          <Trans>Privacy policy</Trans>
        </a>
`,
  ),
  remove(
    "wording/mail-provider-stoat",
    `${C}/components/auth/src/flows/MailProvider.tsx`,
    `    case "revolt.chat":
    case "revolt.wtf":
    case "stoat.chat":
      return ["Dablo Mail", "https://webmail.revolt.wtf"];
`,
  ),
  // Without a real address the page offered "Open revolt.wtf"; now it offers nothing.
  substitute({
    id: "wording/check-email-default",
    file: `${C}/components/auth/src/flows/FlowCheck.tsx`,
    find: 'let email = "postmaster@revolt.wtf";',
    replace: 'let email = "";',
  }),
];

// "By creating this server/bot, you agree to the Community Guidelines" linked to
// Stoat's guidelines: the sentence goes, and the Text import with it.
const guidelines = (what) => `          <Text>
            <Trans>
              By creating this ${what}, you agree to the{" "}
              <a
                href="https://stoat.chat/legal/community-guidelines"
                target="_blank"
                rel="noreferrer"
                style={{
                  color: "var(--md-sys-color-primary)",
                }}
              >
                <Trans>Community Guidelines</Trans>
              </a>
              .
            </Trans>
          </Text>
`;
const modals = ["Server", "Bot"].flatMap((name) => {
  const file = `${C}/components/modal/modals/Create${name}.tsx`;
  return [
    remove(`wording/create-${name.toLowerCase()}-guidelines`, file, guidelines(name.toLowerCase())),
    substitute({
      id: `wording/create-${name.toLowerCase()}-text-import`,
      file,
      find: 'import { Column, Dialog, DialogProps, Form2, Text } from "@revolt/ui";',
      replace: 'import { Column, Dialog, DialogProps, Form2 } from "@revolt/ui";',
    }),
  ];
});
modals.push(
  substitute({
    id: "wording/join-server-placeholder",
    file: `${C}/components/modal/modals/JoinServer.tsx`,
    find: 'placeholder="stt.gg/wVEJDGVs"',
    replace: 'placeholder="wVEJDGVs"',
  }),
);

// Errors and loading: no links to Stoat's support site.
const support = [
  substitute({
    id: "wording/error-blocked-by-shield",
    file: `${C}/components/i18n/errors.tsx`,
    find: `            <Trans>
              This sign up is marked as spam. Please see{" "}
              <a
                href="https://support.stoat.chat/kb/safety/blocked-for-spam"
                target="_blank"
                rel="noreferrer"
              >
                this support article.
              </a>
            </Trans>
`,
    replace: "            <Trans>This sign up is marked as spam.</Trans>\n",
  }),
  // The troubleshooting notice stays, without its link to support.stoat.chat.
  remove(
    "wording/loading-troubleshooting-url",
    LOADING,
    `/**
 * Connection troubleshooting knowledge base article
 */
const TROUBLESHOOTING_URL =
  "https://support.stoat.chat/kb/troubleshooting/connection-issues";

`,
  ),
  remove(
    "wording/loading-troubleshooting-link",
    LOADING,
    `              url={TROUBLESHOOTING_URL}
              action={<Trans>Troubleshooting</Trans>}
`,
  ),
  substitute({
    id: "wording/loading-notice-optional-link",
    file: LOADING,
    find: "  url: string;\n  action: JSX.Element;\n}) {\n",
    replace: "  url?: string;\n  action?: JSX.Element;\n}) {\n",
  }),
  substitute({
    id: "wording/loading-notice-button",
    file: LOADING,
    find: `      <Button
        variant="text"
        onPress={() => window.open(props.url, "_blank", "noopener,noreferrer")}
      >
        {props.action}
      </Button>
`,
    replace: `      <Show when={props.url}>
        <Button
          variant="text"
          onPress={() =>
            window.open(props.url, "_blank", "noopener,noreferrer")
          }
        >
          {props.action}
        </Button>
      </Show>
`,
  }),
];

// GIF picker: "Learn more" opened Stoat's blog (stoat.gg); "Got it" stays.
const gifs = [
  remove(
    "wording/gifbox-learn-more-url",
    GIFS,
    `/**
 * Link to more information about Gifbox
 */
const GIFBOX_LEARN_MORE_URL = "https://stoat.gg/meet-gifbox";

`,
  ),
  remove(
    "wording/gifbox-learn-more",
    GIFS,
    `          <Button
            variant="text"
            onPress={() =>
              window.open(
                GIFBOX_LEARN_MORE_URL,
                "_blank",
                "noopener,noreferrer",
              )
            }
          >
            <Trans>Learn more</Trans>
          </Button>
`,
  ),
];

// Settings, Desktop: Discord presence is off in Dablo's desktop app
// (desktop/src/native/discordRpc.ts never starts it: it ran under Stoat's Discord
// application and showed "Join Stoat" with a stoat.chat button), so its toggle
// ("Rep Dablo using Discord rich presence") goes. The config key stays: the app
// still syncs it.
const desktopSettings = [
  remove(
    "wording/desktop-discord-rpc",
    `${C}/components/app/interface/settings/user/Native.tsx`,
    `        {CheckboxButton(
          "discordRpc",
          "groups_2",
          t\`Discord RPC\`,
          t\`Rep Dablo using Discord rich presence.\`,
        )}
`,
  ),
];

export default [
  ...appUpsell,
  ...loginFooter,
  ...home,
  ...discover,
  ...serverSettings,
  ...feedback,
  ...settings,
  ...language,
  ...bots,
  ...badges,
  ...authFlows,
  ...modals,
  ...support,
  ...gifs,
  ...desktopSettings,
];
