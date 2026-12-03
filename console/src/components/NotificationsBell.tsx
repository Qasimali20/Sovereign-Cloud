import CheckCircleOutline from "@mui/icons-material/CheckCircleOutlineOutlined";
import ErrorOutline from "@mui/icons-material/ErrorOutlineOutlined";
import InfoOutlined from "@mui/icons-material/InfoOutlined";
import NotificationsNoneOutlined from "@mui/icons-material/NotificationsNoneOutlined";
import WarningAmberOutlined from "@mui/icons-material/WarningAmberOutlined";
import type { SvgIconComponent } from "@mui/icons-material";
import {
  Badge,
  Box,
  Button,
  Divider,
  IconButton,
  List,
  ListItemButton,
  Popover,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

import { useMarkAllRead, useMarkRead, useNotifications, type Notification, type NotificationLevel } from "../api/notifications";
import { fullDateTime, relativeTime } from "../format";
import { brand } from "../theme";

const LEVELS: Record<NotificationLevel, { icon: SvgIconComponent; color: string }> = {
  info: { icon: InfoOutlined, color: brand.inkSoft },
  success: { icon: CheckCircleOutline, color: brand.okText },
  warning: { icon: WarningAmberOutlined, color: brand.warnText },
  error: { icon: ErrorOutline, color: brand.errText },
};

function Item({ item, onOpen }: { item: Notification; onOpen: (item: Notification) => void }) {
  const { icon: Icon, color } = LEVELS[item.level] ?? LEVELS.info;
  return (
    <ListItemButton
      onClick={() => onOpen(item)}
      sx={{ alignItems: "flex-start", gap: 1.25, py: 1.25, bgcolor: item.read ? "transparent" : brand.greenTint }}
    >
      <Icon fontSize="small" sx={{ color, mt: 0.25 }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Stack direction="row" sx={{ gap: 1, alignItems: "baseline" }}>
          <Typography sx={{ flex: 1, fontSize: 14, fontWeight: item.read ? 500 : 700, color: brand.ink }}>{item.title}</Typography>
          <Tooltip title={fullDateTime(item.at)}>
            <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: "nowrap" }}>
              {relativeTime(item.at)}
            </Typography>
          </Tooltip>
        </Stack>
        {item.body && (
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}
          >
            {item.body}
          </Typography>
        )}
      </Box>
      {!item.read && <Box aria-hidden sx={{ width: 8, height: 8, mt: 0.75, borderRadius: "50%", bgcolor: brand.green, flex: "none" }} />}
    </ListItemButton>
  );
}

/** The app-bar bell: unread count, the newest notifications, and links to what they are about. */
export function NotificationsBell() {
  const navigate = useNavigate();
  const { data } = useNotifications();
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const unread = data?.unread ?? 0;
  const items = data?.items ?? [];

  const open = (item: Notification) => {
    if (!item.read) markRead.mutate(item.id);
    setAnchor(null);
    if (item.link.startsWith("/")) navigate(item.link); // only console routes
  };

  return (
    <>
      <Tooltip title="Notifications">
        <IconButton
          aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
          aria-haspopup="dialog"
          onClick={(e) => setAnchor(e.currentTarget)}
        >
          <Badge badgeContent={unread} max={9} color="primary" invisible={unread === 0}>
            <NotificationsNoneOutlined fontSize="small" />
          </Badge>
        </IconButton>
      </Tooltip>
      <Popover
        open={Boolean(anchor)}
        anchorEl={anchor}
        onClose={() => setAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        transformOrigin={{ vertical: "top", horizontal: "right" }}
        slotProps={{ paper: { sx: { width: 380, maxWidth: "calc(100vw - 32px)", border: `1px solid ${brand.line}`, mt: 1 } } }}
      >
        <Stack direction="row" sx={{ alignItems: "center", px: 2, py: 1.25 }}>
          <Typography sx={{ fontWeight: 600, flex: 1 }}>Notifications</Typography>
          <Button size="small" disabled={unread === 0 || markAll.isPending} onClick={() => markAll.mutate()}>
            Mark all as read
          </Button>
        </Stack>
        <Divider />
        {items.length === 0 ? (
          <Stack sx={{ alignItems: "center", gap: 1, py: 5, px: 3, textAlign: "center", color: "text.secondary" }}>
            <NotificationsNoneOutlined sx={{ fontSize: 32, opacity: 0.6 }} />
            <Typography variant="body2">You're all caught up. We'll let you know when something needs your attention.</Typography>
          </Stack>
        ) : (
          <List dense disablePadding sx={{ maxHeight: 440, overflowY: "auto" }} aria-label="Notifications">
            {items.map((item) => (
              <Item key={item.id} item={item} onOpen={open} />
            ))}
          </List>
        )}
      </Popover>
    </>
  );
}
