// ===== send-email.ts =====
// Sends one email through Resend, and never throws: a dropped connection is just "not sent",
// so whatever was already saved stays saved and the next person's email still goes.
//
//     sendEmail(key, mail) -> true = Resend took it, false = it didn't go (the reason is in the logs)

export interface Mail {
    from: string;
    to: string[];
    subject: string;
    text: string;
    html?: string;
    reply_to?: string;
    attachments?: { filename: string; content: string }[];
}

export async function sendEmail(key: string, mail: Mail): Promise<boolean> {
    try {
        const sent = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" },
            body: JSON.stringify(mail)
        });
        if (!sent.ok) console.error("Resend:", sent.status, await sent.text());
        return sent.ok;
    } catch (e) {
        console.error("Resend couldn't be reached", e);
        return false;
    }
}
