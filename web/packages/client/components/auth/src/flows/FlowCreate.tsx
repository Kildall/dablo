import { Trans } from "@lingui-solid/solid/macro";

import { CONFIGURATION } from "@revolt/common";
import { useNavigate } from "@revolt/routing";
import { Button, Row, iconSize } from "@revolt/ui";

import MdArrowBack from "@material-design-icons/svg/filled/arrow_back.svg?component-solid";

import { useApi, useClient } from "../../../client";

import { FlowTitle } from "./Flow";
import { setFlowCheckEmail } from "./FlowCheck";
import { Fields, Form } from "./Form";

/**
 * Flow for creating a new account
 */
export default function FlowCreate() {
  const api = useApi();
  const client = useClient();
  const navigate = useNavigate();

  // Check if invite-only mode is enabled
  const inviteOnly = client().configuration?.features.invite_only;

  /**
   * Create an account
   * @param data Form Data
   */
  async function create(data: FormData) {
    const email = data.get("email") as string;
    const password = data.get("password") as string;
    const captcha = data.get("captcha") as string;
    const inviteToken = data.get("invite_token") as string;

    const requestBody: {
      email: string;
      password: string;
      captcha: string;
      invite?: string;
    } = {
      email,
      password,
      captcha,
    };

    // Include invite_token if provided
    if (inviteToken) {
      requestBody.invite = inviteToken;
    }

    await api.post("/auth/account/create", requestBody);

    // Check if email verification should be skipped based on client configuration
    // When invite_only is enabled and user provided an invite token, skip email verification
    const inviteOnly = client().configuration?.features.invite_only;
    const skipEmailVerification = inviteOnly && inviteToken;

    if (skipEmailVerification) {
      // No email confirmation required for invited users, navigate to login with credentials for auto-login
      navigate("/login/auth", {
        replace: true,
        state: {
          email,
          password,
          autoLogin: true,
        },
      });
      return;
    }

    // Email confirmation required, proceed with current flow
    setFlowCheckEmail(email);
    navigate("/login/check", { replace: true });
  }

  return (
    <>
      <FlowTitle subtitle={<Trans>Create an account</Trans>} emoji="wave">
        <Trans>Hello!</Trans>
      </FlowTitle>
      <Form onSubmit={create} captcha={CONFIGURATION.HCAPTCHA_SITEKEY}>
        <Fields
          fields={[
            "email",
            "password",
            ...(inviteOnly ? (["invite_token"] as const) : []),
          ]}
        />
        <Row justify>
          <a href="..">
            <Button variant="text">
              <MdArrowBack {...iconSize("1.2em")} /> <Trans>Back</Trans>
            </Button>
          </a>
          <Button type="submit">
            <Trans>Register</Trans>
          </Button>
        </Row>
      </Form>
      {import.meta.env.DEV && (
        <div
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            background: "white",
            color: "black",
            cursor: "pointer",
          }}
          onClick={() => {
            setFlowCheckEmail("insert@stoat.chat");
            navigate("/login/check", { replace: true });
          }}
        >
          Mock Submission
        </div>
      )}
    </>
  );
}
