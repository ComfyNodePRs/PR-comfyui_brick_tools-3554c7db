import os
import re
from dataclasses import dataclass
from typing import List

import folder_paths

from .utils import safe_makedirs, sanitize_for_filename

DEFAULT_PROJECT_NAME = '0000_base'
PROJECT_NAME_EXAMPLE = '1234_Client Name_Project_Name'
PROJECT_NAME_HINT = 'Project name must be copied from the project folder name.'
PROJECT_NAME_RULE_MESSAGE = (
    f'{PROJECT_NAME_HINT} Project folder name must follow company format: '
    f'{PROJECT_NAME_EXAMPLE} (4 digits, underscore, office name, underscore, project name).'
)
PROJECT_NAME_SEGMENT_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 _.,&()+\-']*$")


@dataclass
class ProjectPaths:
    output_root: str
    projects_root: str
    project_name: str
    project_root: str
    images_root: str
    sequences_root: str
    videos_root: str
    metadata_root: str
    logs_root: str


def get_output_root() -> str:
    return folder_paths.get_output_directory()


def get_projects_root() -> str:
    return safe_makedirs(os.path.join(get_output_root(), 'projects'))


def list_projects(include_default: bool = True) -> List[str]:
    root = get_projects_root()
    projects = []
    if os.path.exists(root):
        for entry in os.listdir(root):
            full = os.path.join(root, entry)
            if os.path.isdir(full):
                projects.append(entry)
    if include_default and DEFAULT_PROJECT_NAME not in projects:
        projects.append(DEFAULT_PROJECT_NAME)
    return sorted(projects, key=lambda x: (x != DEFAULT_PROJECT_NAME, x.lower()))


def validate_project_folder_name(project_name: str, allow_default: bool = False) -> str:
    clean_name = (project_name or '').strip()
    if not clean_name:
        raise ValueError('Project name is required.')

    if clean_name == DEFAULT_PROJECT_NAME and allow_default:
        return clean_name
    if clean_name == DEFAULT_PROJECT_NAME:
        raise ValueError(
            f'"{DEFAULT_PROJECT_NAME}" is only a placeholder. Create/select the real project folder instead.'
        )

    sanitized = sanitize_for_filename(clean_name, fallback='')
    if sanitized != clean_name:
        raise ValueError(f'{PROJECT_NAME_RULE_MESSAGE} Avoid invalid filename characters.')

    parts = clean_name.split('_', 2)
    if len(parts) != 3:
        raise ValueError(PROJECT_NAME_RULE_MESSAGE)

    code, office_name, project_title = parts
    if len(code) != 4 or not code.isdigit():
        raise ValueError(PROJECT_NAME_RULE_MESSAGE)
    if not PROJECT_NAME_SEGMENT_RE.match(office_name):
        raise ValueError(PROJECT_NAME_RULE_MESSAGE)
    if not PROJECT_NAME_SEGMENT_RE.match(project_title):
        raise ValueError(PROJECT_NAME_RULE_MESSAGE)

    return clean_name


def project_exists(project_name: str) -> bool:
    clean_name = validate_project_folder_name(project_name)
    return os.path.isdir(os.path.join(get_projects_root(), clean_name))


def ensure_project(project_name: str) -> ProjectPaths:
    clean_name = validate_project_folder_name(project_name)
    output_root = get_output_root()
    projects_root = get_projects_root()
    project_root = safe_makedirs(os.path.join(projects_root, clean_name))

    paths = ProjectPaths(
        output_root=output_root,
        projects_root=projects_root,
        project_name=clean_name,
        project_root=project_root,
        images_root=os.path.join(project_root, 'images'),
        sequences_root=os.path.join(project_root, 'sequences'),
        videos_root=os.path.join(project_root, 'videos'),
        metadata_root=os.path.join(project_root, 'metadata'),
        logs_root=os.path.join(project_root, 'logs'),
    )

    for path in (paths.images_root, paths.sequences_root, paths.videos_root, paths.metadata_root, paths.logs_root):
        safe_makedirs(path)

    return paths
