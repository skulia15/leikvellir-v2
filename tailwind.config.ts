import { type Config } from "tailwindcss";
import { fontFamily } from "tailwindcss/defaultTheme";

export default {
  darkMode: ["class"],
  content: ["./src/**/*.tsx"],
  theme: {
    extend: {
      screens: {
        // Phones held sideways
        short: { raw: "(max-height: 500px)" },
      },
      fontFamily: {
        sans: ["var(--font-outfit)", ...fontFamily.sans],
        display: ["var(--font-outfit)", ...fontFamily.sans],
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
      colors: {
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        chart: {
          "1": "hsl(var(--chart-1))",
          "2": "hsl(var(--chart-2))",
          "3": "hsl(var(--chart-3))",
          "4": "hsl(var(--chart-4))",
          "5": "hsl(var(--chart-5))",
        },
        status: {
          open: "hsl(var(--status-open))",
          "open-surface": "hsl(var(--status-open-surface))",
          limited: "hsl(var(--status-limited))",
          "limited-surface": "hsl(var(--status-limited-surface))",
          closed: "hsl(var(--status-closed))",
          "closed-surface": "hsl(var(--status-closed-surface))",
        },
        terrain: {
          terracotta: "hsl(var(--terrain-terracotta))",
          moss: "hsl(var(--terrain-moss))",
          gold: "hsl(var(--terrain-gold))",
          water: "hsl(var(--terrain-water))",
          heather: "hsl(var(--terrain-heather))",
          stone: "hsl(var(--terrain-stone))",
          "moss-text": "hsl(var(--terrain-moss-text))",
          "water-text": "hsl(var(--terrain-water-text))",
          "gold-text": "hsl(var(--terrain-gold-text))",
          "heather-text": "hsl(var(--terrain-heather-text))",
        },
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
} satisfies Config;
