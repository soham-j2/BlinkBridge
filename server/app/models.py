from typing import Literal, Optional
from pydantic import BaseModel, Field

RequestStatus = Literal["QUEUED", "SENT", "RECEIVED", "COMING", "DONE", "NOT_DELIVERED"]
RequestPriority = Literal[1, 2, 3]
CareMode = Literal["hospital", "home"]
InteractionMode = Literal["independent", "assisted"]


class RequestMessage(BaseModel):
    v: int = 1
    type: Literal["request"] = "request"
    requestId: str = Field(..., min_length=1)
    bedId: str = Field(..., min_length=1)
    sessionId: str = Field(default="default", min_length=1)
    careMode: CareMode = "hospital"
    interactionMode: InteractionMode = "independent"
    category: str = Field(..., min_length=1)
    detail: str = Field(..., min_length=1)
    severity: Optional[Literal["little", "medium", "very_bad"]] = None
    priority: RequestPriority
    createdAt: int
    status: RequestStatus = "SENT"


class HeartbeatMessage(BaseModel):
    v: int = 1
    type: Literal["heartbeat"] = "heartbeat"
    bedId: str = Field(..., min_length=1)
    sessionId: str = Field(default="default", min_length=1)
    careMode: CareMode = "hospital"
    cameraOk: bool
    faceDetected: bool
    timestamp: int


class StatusUpdateBody(BaseModel):
    status: RequestStatus
    nurseReply: Optional[str] = None
    actor: str = "nurse"


class PinAuthBody(BaseModel):
    pin: str


class QuestionBoardBody(BaseModel):
    bedId: str
    question: str = Field(..., min_length=1, max_length=140)
    optionA: str = Field(..., min_length=1, max_length=60)
    optionB: str = Field(..., min_length=1, max_length=60)


class CalibrationBody(BaseModel):
    bedId: str
    openLevel: float
    closedLevel: float
    closeThreshold: float
    reopenThreshold: float
    separation: float
    calibratedAt: int

