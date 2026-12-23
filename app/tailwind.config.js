/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        // 开源版统一使用无衬线字体，保留 serif / kai / latin 别名以兼容现有样式类
        serif: ['Inter', '"Noto Sans SC"', '"Source Han Sans SC"', '-apple-system', 'BlinkMacSystemFont', '"PingFang SC"', '"Microsoft YaHei"', 'system-ui', 'sans-serif'],
        kai: ['Inter', '"Noto Sans SC"', '-apple-system', '"PingFang SC"', 'system-ui', 'sans-serif'],
        sans: ['Inter', '"Noto Sans SC"', '"Source Han Sans SC"', '-apple-system', 'BlinkMacSystemFont', '"PingFang SC"', '"Microsoft YaHei"', 'system-ui', 'sans-serif'],
        latin: ['Inter', '"Noto Sans SC"', 'system-ui', 'sans-serif'],
      },
      colors: {
        paper: "hsl(var(--paper) / <alpha-value>)",
        "paper-raised": "hsl(var(--paper-raised) / <alpha-value>)",
        "paper-sunken": "hsl(var(--paper-sunken) / <alpha-value>)",
        ink: "hsl(var(--ink) / <alpha-value>)",
        "ink-2": "hsl(var(--ink-2) / <alpha-value>)",
        "ink-3": "hsl(var(--ink-3) / <alpha-value>)",
        line: "hsl(var(--line) / <alpha-value>)",
        "line-strong": "hsl(var(--line-strong) / <alpha-value>)",
        cinnabar: "hsl(var(--cinnabar) / <alpha-value>)",
        "cinnabar-hover": "hsl(var(--cinnabar-hover) / <alpha-value>)",
        "cinnabar-wash": "hsl(var(--cinnabar-wash) / <alpha-value>)",
        pine: "hsl(var(--pine) / <alpha-value>)",
        "pine-wash": "hsl(var(--pine-wash) / <alpha-value>)",
        rattan: "hsl(var(--rattan) / <alpha-value>)",
        "rattan-wash": "hsl(var(--rattan-wash) / <alpha-value>)",
        dai: "hsl(var(--dai) / <alpha-value>)",
        "dai-hover": "hsl(var(--dai-hover) / <alpha-value>)",
        "dai-wash": "hsl(var(--dai-wash) / <alpha-value>)",
        bamboo: "hsl(var(--bamboo) / <alpha-value>)",
        "bamboo-wash": "hsl(var(--bamboo-wash) / <alpha-value>)",
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive) / <alpha-value>)",
          foreground: "hsl(var(--destructive-foreground) / <alpha-value>)",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
        sidebar: {
          DEFAULT: "hsl(var(--sidebar-background))",
          foreground: "hsl(var(--sidebar-foreground))",
          primary: "hsl(var(--sidebar-primary))",
          "primary-foreground": "hsl(var(--sidebar-primary-foreground))",
          accent: "hsl(var(--sidebar-accent))",
          "accent-foreground": "hsl(var(--sidebar-accent-foreground))",
          border: "hsl(var(--sidebar-border))",
          ring: "hsl(var(--sidebar-ring))",
        },
      },
      borderRadius: {
        xl: "calc(var(--radius) + 4px)",
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
        xs: "calc(var(--radius) - 6px)",
      },
      boxShadow: {
        xs: "0 1px 2px 0 rgb(0 0 0 / 0.04)",
        card: "0 1px 2px hsl(var(--ink) / 0.035), 0 14px 34px -30px hsl(var(--ink) / 0.45)",
        float: "0 18px 48px -28px hsl(var(--ink) / 0.5)",
      },
      keyframes: {
        "accordion-down": {
          from: { height: "0" },
          to: { height: "var(--radix-accordion-content-height)" },
        },
        "accordion-up": {
          from: { height: "var(--radix-accordion-content-height)" },
          to: { height: "0" },
        },
        "caret-blink": {
          "0%,70%,100%": { opacity: "1" },
          "20%,50%": { opacity: "0" },
        },
      },
      animation: {
        "accordion-down": "accordion-down 0.2s ease-out",
        "accordion-up": "accordion-up 0.2s ease-out",
        "caret-blink": "caret-blink 1.25s ease-out infinite",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
}