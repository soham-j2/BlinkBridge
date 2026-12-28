import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bath,
  Check,
  Droplet,
  Fan,
  Flame,
  Heart,
  Home,
  Lightbulb,
  MessageSquare,
  Moon,
  Move,
  Phone,
  Snowflake,
  User,
  X
} from 'lucide-react';
import type { MenuItem } from '../interaction/menus';

interface MenuIconProps {
  name: MenuItem['icon'];
  size?: number;
}

export const MenuIcon: React.FC<MenuIconProps> = ({ name, size = 44 }) => {
  switch (name) {
    case 'alert':
      return <AlertTriangle size={size} aria-hidden="true" />;
    case 'message':
      return <MessageSquare size={size} aria-hidden="true" />;
    case 'heart':
      return <Heart size={size} aria-hidden="true" />;
    case 'activity':
      return <Activity size={size} aria-hidden="true" />;
    case 'home':
      return <Home size={size} aria-hidden="true" />;
    case 'moon':
      return <Moon size={size} aria-hidden="true" />;
    case 'check':
      return <Check size={size} aria-hidden="true" />;
    case 'x':
      return <X size={size} aria-hidden="true" />;
    case 'droplet':
      return <Droplet size={size} aria-hidden="true" />;
    case 'bath':
      return <Bath size={size} aria-hidden="true" />;
    case 'move':
      return <Move size={size} aria-hidden="true" />;
    case 'flame':
      return <Flame size={size} aria-hidden="true" />;
    case 'snowflake':
      return <Snowflake size={size} aria-hidden="true" />;
    case 'arrow_left':
      return <ArrowLeft size={size} aria-hidden="true" />;
    case 'phone':
      return <Phone size={size} aria-hidden="true" />;
    case 'fan':
      return <Fan size={size} aria-hidden="true" />;
    case 'lightbulb':
      return <Lightbulb size={size} aria-hidden="true" />;
    case 'user':
      return <User size={size} aria-hidden="true" />;
  }
};

