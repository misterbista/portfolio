const productionUrl = "https://piyushrajbista.com.np";

export const siteConfig = {
  name: "Piyushraj Bista",
  role: "Full Stack Developer",
  title: "Piyushraj Bista — Full Stack Developer",
  introduction: "I’m Piyushraj, a full-stack software engineer in Kathmandu.",
  description:
    "I build web and mobile apps for aged care and NDIS providers. I specialise in React, TypeScript, C# and .NET.",
  url: process.env.NEXT_PUBLIC_SITE_URL ?? productionUrl,
  email: "piyushrajbista@outlook.com",
  location: "Kathmandu, Nepal",
  links: {
    github: "https://github.com/misterbista",
    linkedin: "https://linkedin.com/in/piyushraj-bista-a692a6260",
  },
  expertise: [
    "Full-stack development",
    ".NET",
    "ASP.NET Core",
    ".NET BackgroundService",
    "React",
    "Angular",
    "Microsoft SQL Server",
    "Azure",
    "Enterprise software",
    "Production systems",
  ],
} as const;

