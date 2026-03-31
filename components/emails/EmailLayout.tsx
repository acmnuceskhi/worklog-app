import * as React from "react";
import {
  Html,
  Head,
  Preview,
  Body,
  Container,
  Section,
  Text,
  Link,
} from "@react-email/components";
import { getEmailAppBaseUrl } from "@/lib/email/utils";
import { emailTheme } from "./theme";

const { colors, fonts, spacing } = emailTheme;

export interface EmailLayoutProps {
  children: React.ReactNode;
  title: string;
  previewText?: string;
  recipientName?: string;
  recipientEmail: string;
}

const bodyStyle = {
  backgroundColor: colors.pageBgStart,
  backgroundImage: `linear-gradient(160deg, ${colors.pageBgStart} 0%, ${colors.pageBgEnd} 100%)`,
  fontFamily: fonts.family,
  margin: 0,
  padding: 0,
  width: "100%",
};

const containerStyle = {
  backgroundColor: colors.surface,
  border: `1px solid ${colors.border}`,
  borderRadius: "12px",
  margin: `${spacing["3xl"]} auto`,
  maxWidth: "600px",
  padding: 0,
};

const headerStyle = {
  backgroundColor: colors.text,
  borderBottom: `3px solid ${colors.primary}`,
  borderRadius: "12px 12px 0 0",
  padding: spacing.xl,
  textAlign: "center" as const,
};

const headerTextStyle = {
  color: colors.surface,
  fontSize: fonts.size["2xl"],
  fontWeight: fonts.weight.bold,
  margin: 0,
};

const contentStyle = {
  padding: spacing["2xl"],
};

const footerStyle = {
  backgroundColor: colors.surfaceMuted,
  borderTop: `1px solid ${colors.borderLight}`,
  padding: spacing.xl,
  textAlign: "center" as const,
};

const footerTextStyle = {
  color: colors.textMuted,
  fontSize: fonts.size.xs,
  margin: `${spacing.xs} 0`,
};

const footerLinkStyle = {
  color: colors.primary,
  textDecoration: "none",
};

export const EmailLayout: React.FC<EmailLayoutProps> = ({
  children,
  title,
  previewText,
  recipientName,
  recipientEmail,
}) => {
  const greeting = recipientName ? `Hello ${recipientName}!` : "Hello!";
  const appBaseUrl = getEmailAppBaseUrl();

  return (
    <Html>
      <Head>
        <title>{title}</title>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <meta name="x-apple-disable-message-reformatting" />
        <meta name="color-scheme" content="light dark" />
        <meta name="supported-color-schemes" content="light dark" />
      </Head>
      {previewText && <Preview>{previewText}</Preview>}
      <Body style={bodyStyle}>
        <Container style={containerStyle}>
          {/* Header */}
          <Section style={headerStyle}>
            <Text style={headerTextStyle}>Worklog App</Text>
          </Section>

          {/* Content */}
          <Section style={contentStyle}>
            <Text
              style={{
                color: colors.text,
                fontSize: fonts.size.lg,
                fontWeight: fonts.weight.medium,
                marginBottom: spacing.lg,
              }}
            >
              {greeting}
            </Text>
            {children}
          </Section>

          {/* Footer */}
          <Section style={footerStyle}>
            <Text style={footerTextStyle}>
              This email was sent to {recipientEmail}. Please do not reply to
              this email.
            </Text>
            <Text style={footerTextStyle}>
              For help, contact the inviter listed in this email.
            </Text>
            <Text style={footerTextStyle}>
              © 2026 Worklog App. All rights reserved.
            </Text>
            <Text style={footerTextStyle}>
              <Link href={appBaseUrl} style={footerLinkStyle}>
                Open Worklog App
              </Link>
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
};
